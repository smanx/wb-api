process.on('unhandledRejection', (err) => console.error('[unhandledRejection]', err));
process.on('uncaughtException', (err) => console.error('[uncaughtException]', err));

const express = require('express');
const config = process.env.CONFIG_JSON ? JSON.parse(process.env.CONFIG_JSON) : require('../config.json');
const MODEL_PREFIX = config.modelPrefix || '';
const { refreshAccessToken, getModels, chatCompletion, decodeJwtPayload, cookieLogin, getUsage } = require('./wb-api');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || 'admin';

function basicAuth(req, res, next) {
  const header = req.headers['authorization'];
  if (!header || !header.startsWith('Basic ')) {
    res.setHeader('WWW-Authenticate', 'Basic realm="admin"');
    return res.status(401).send('Unauthorized');
  }
  const decoded = Buffer.from(header.slice(6), 'base64').toString('utf-8');
  const [user, pass] = decoded.split(':');
  if (user !== ADMIN_USER || pass !== ADMIN_PASS) {
    return res.status(403).send('Forbidden');
  }
  next();
}

// Per-account state
const accounts = config.accounts.map((acct, i) => ({
  index: i,
  type: acct.accessToken ? 'token' : 'cookie',
  enabled: acct.enabled === true,
  status: 'pending',
  error: null,
  userInfo: null,
  usage: null,
  accessToken: null,
  refreshToken: null,
  refreshTimer: null,
  expireTimer: null,
}));

let roundRobinIndex = 0;
let cachedModels = null;
let cachedModelsAccount = null;

function setAccountHeaders(res, acct) {
  if (!acct) return;
  res.setHeader('X-Account-Index', String(acct.index));
  if (acct.userInfo?.preferred_username) {
    res.setHeader('X-Account-User', acct.userInfo.preferred_username);
  }
}

function isQuotaExhausted(acct) {
  if (!acct.usage) return false;
  const plan = acct.usage.Accounts?.[0];
  if (!plan || !plan.PackageName) return true;
  if (plan.CapacityRemain != null && plan.CapacityRemain <= 0) return true;
  return false;
}

function getRoundRobinAccount() {
  let active = accounts.filter(a => a.enabled && a.status === 'active' && !isQuotaExhausted(a));
  if (active.length === 0) {
    const pending = accounts.find(a => a.enabled && a.status === 'pending');
    if (pending) throw new PendingLogin(pending.index);
    throw new Error('No active accounts');
  }
  const acct = active[roundRobinIndex % active.length];
  roundRobinIndex++;
  return acct;
}

class PendingLogin extends Error {
  constructor(idx) { super(); this.idx = idx; }
}

async function loginAccount(idx) {
  const acct = accounts[idx];
  const raw = config.accounts[idx];
  acct.status = 'pending';
  try {
    if (raw.accessToken) {
      // Direct accessToken mode
      console.log(`[account #${idx}] using direct accessToken`);
      acct.accessToken = raw.accessToken;
      acct.userInfo = decodeJwtPayload(raw.accessToken);
      acct.status = 'active';
      acct.error = null;
      console.log(`[account #${idx}] active, user:`, acct.userInfo.preferred_username || acct.userInfo.sub);
    } else {
      // Cookie + deviceToken mode
      console.log(`[account #${idx}] cookieLogin`);
      const data = await cookieLogin(raw.cookie, raw.deviceToken);
      acct.accessToken = data.accessToken;
      acct.refreshToken = data.refreshToken;
      acct.userInfo = decodeJwtPayload(data.accessToken);
      acct.status = 'active';
      acct.error = null;
      console.log(`[account #${idx}] login success, user:`, acct.userInfo.preferred_username || acct.userInfo.sub);

      // fetch usage
      try {
        const usageData = await getUsage(raw.cookie);
        acct.usage = usageData;
      } catch (e) {
        console.error(`[account #${idx}] getUsage failed:`, e.message);
      }

      scheduleRefresh(idx, data.expiresIn, data.refreshExpiresIn);
    }
  } catch (err) {
    acct.status = 'error';
    acct.error = err.message;
    console.error(`[account #${idx}] failed:`, err.message);
  }
}

function scheduleRefresh(idx, expiresIn, refreshExpiresIn) {
  const acct = accounts[idx];
  clearTimeout(acct.refreshTimer);
  clearTimeout(acct.expireTimer);

  const MAX_TIMEOUT = 2147483647;
  const expireMs = Math.min((expiresIn - 60) * 1000, MAX_TIMEOUT);
  acct.expireTimer = setTimeout(() => {
    acct.accessToken = null;
    acct.refreshToken = null;
    acct.status = 'pending';
  }, expireMs);

  // Rotate token every 7 days regardless of actual expiry
  const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
  const refreshMs = Math.min(SEVEN_DAYS, (refreshExpiresIn - 300) * 1000, MAX_TIMEOUT);
  acct.refreshTimer = setTimeout(async () => {
    await rotateToken(idx);
  }, refreshMs);
}

async function rotateToken(idx) {
  const acct = accounts[idx];
  if (!acct.refreshToken) {
    await loginAccount(idx);
    return;
  }
  try {
    console.log(`[account #${idx}] rotating token`);
    const data = await refreshAccessToken(acct.refreshToken);
    acct.accessToken = data.accessToken;
    acct.refreshToken = data.refreshToken;
    acct.userInfo = decodeJwtPayload(data.accessToken);
    acct.status = 'active';
    acct.error = null;
    scheduleRefresh(idx, data.expiresIn, data.refreshExpiresIn);
    console.log(`[account #${idx}] rotation success`);
  } catch (err) {
    console.error(`[account #${idx}] rotation failed:`, err.message, '- trying re-login');
    try {
      await loginAccount(idx);
    } catch (loginErr) {
      console.error(`[account #${idx}] re-login also failed, cookie may have expired:`, loginErr.message);
      // Cookie expired — needs manual update
    }
  }
}

async function ensureModels() {
  if (cachedModels) return cachedModels;
  for (const acct of accounts) {
    if (!acct.enabled || acct.status !== 'active' || isQuotaExhausted(acct)) continue;
    try {
      console.log('[models] fetching via account #' + acct.index);
      const data = await getModels(acct.accessToken, acct.userInfo.sub);
      cachedModels = data.models;
      cachedModelsAccount = acct;
      console.log('[models] loaded', data.models.length, 'models');
      return cachedModels;
    } catch (err) { /* try next */ }
  }
  // login pending accounts and retry
  for (const acct of accounts) {
    if (!acct.enabled || acct.status !== 'pending') continue;
    await loginAccount(acct.index);
    if (acct.status === 'active' && !isQuotaExhausted(acct)) {
      try {
        console.log('[models] fetching via account #' + acct.index);
        const data = await getModels(acct.accessToken, acct.userInfo.sub);
        cachedModels = data.models;
        cachedModelsAccount = acct;
        console.log('[models] loaded', data.models.length, 'models');
        return cachedModels;
      } catch (err) { /* try next */ }
    }
  }
  throw new Error('Failed to fetch models from any account');
}

app.use(express.json());

// --- API ---

function accountToJSON(a) {
  const plan = a.usage?.Accounts?.[0];
  return {
    index: a.index,
    type: a.type,
    enabled: a.enabled,
    status: a.status,
    error: a.error,
    userInfo: a.userInfo ? {
      sub: a.userInfo.sub,
      preferred_username: a.userInfo.preferred_username,
      email: a.userInfo.email,
      email_verified: a.userInfo.email_verified,
    } : null,
    plan: plan ? {
      name: plan.PackageName,
      capacityTotal: plan.CapacitySize,
      capacityUsed: plan.CapacityUsed,
      capacityRemain: plan.CapacityRemain,
      cycleStart: plan.CycleStartTime,
      cycleEnd: plan.CycleEndTime,
    } : null,
  };
}

app.get('/api/accounts', basicAuth, async (req, res) => {
  for (const acct of accounts) {
    if (acct.enabled && acct.status === 'pending') {
      await loginAccount(acct.index);
    }
  }
  res.json(accounts.map(accountToJSON));
});

app.post('/api/accounts/refresh', basicAuth, async (req, res) => {
  cachedModels = null;
  await Promise.all(accounts.map((acct, i) => acct.enabled ? loginAccount(i) : Promise.resolve()));
  res.json(accounts.map(accountToJSON));
});

app.post('/api/accounts/:index/refresh', basicAuth, async (req, res) => {
  const idx = parseInt(req.params.index);
  if (isNaN(idx) || idx < 0 || idx >= accounts.length) {
    return res.status(400).json({ error: 'Invalid account index' });
  }
  cachedModels = null;
  await loginAccount(idx);
  res.json(accountToJSON(accounts[idx]));
});

app.post('/api/accounts/:index/check', basicAuth, async (req, res) => {
  const idx = parseInt(req.params.index);
  if (isNaN(idx) || idx < 0 || idx >= accounts.length) {
    return res.status(400).json({ error: 'Invalid account index' });
  }
  const acct = accounts[idx];
  if (acct.status === 'pending') {
    await loginAccount(idx);
  }
  if (acct.status !== 'active' || !acct.accessToken) {
    return res.json({ ok: false, error: acct.error || 'Account not active' });
  }
  // Validate account by fetching models with its own token
  try {
    const data = await getModels(acct.accessToken, acct.userInfo.sub);
    res.json({ ok: true, models: data.models.length });
  } catch (err) {
    res.json({ ok: false, error: err.message });
  }
});

// --- OpenAI-compatible ---

app.get('/v1/models', async (req, res) => {
  try {
    const models = await ensureModels();
    setAccountHeaders(res, cachedModelsAccount);
    const list = models.map(m => ({
      id: MODEL_PREFIX + m.id,
      object: 'model',
      created: Math.floor(Date.now() / 1000),
      owned_by: m.vendor || 'workbuddy',
    }));
    res.json({ object: 'list', data: list });
  } catch (err) {
    console.error('[models] error:', err.message);
    res.status(500).json({ error: { message: err.message } });
  }
});

function cleanDelta(delta) {
  const cleaned = {};
  if (delta.role) cleaned.role = delta.role;
  if (delta.content) cleaned.content = delta.content;
  if (delta.reasoning_content) cleaned.reasoning_content = delta.reasoning_content;
  if (delta.function_call?.name) cleaned.function_call = delta.function_call;
  if (delta.tool_calls?.length) cleaned.tool_calls = delta.tool_calls;
  return cleaned;
}

app.post('/v1/chat/completions', async (req, res) => {
  const stream = req.body.stream !== false;
  const models = await ensureModels();
  const modelName = MODEL_PREFIX ? req.body.model.replace(new RegExp('^' + MODEL_PREFIX.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), '') : req.body.model;
  const modelConfig = models.find(m => m.id === modelName);
  if (!modelConfig) {
    return res.status(400).json({ error: { message: `Model '${req.body.model}' not found` } });
  }
  const wbBody = {
    model: modelName,
    messages: req.body.messages,
    stream: true,
    stream_options: { include_usage: true },
  };
  // 从模型配置补充默认参数
  if (modelConfig.temperature != null) wbBody.temperature = modelConfig.temperature;
  if (modelConfig.maxOutputTokens) wbBody.max_tokens = modelConfig.maxOutputTokens;
  if (modelConfig.reasoning?.effort) wbBody.reasoning_effort = modelConfig.reasoning.effort;
  // 用户显式参数覆盖默认值
  if (req.body.max_tokens) wbBody.max_tokens = req.body.max_tokens;
  if (req.body.temperature !== undefined) wbBody.temperature = req.body.temperature;
  if (req.body.tools) wbBody.tools = req.body.tools;
  if (req.body.tool_choice) wbBody.tool_choice = req.body.tool_choice;
  if (req.body.parallel_tool_calls !== undefined) wbBody.parallel_tool_calls = req.body.parallel_tool_calls;
  if (req.body.response_format) wbBody.response_format = req.body.response_format;
  if (req.body.stop) wbBody.stop = req.body.stop;
  if (req.body.top_p !== undefined) wbBody.top_p = req.body.top_p;
  if (req.body.frequency_penalty !== undefined) wbBody.frequency_penalty = req.body.frequency_penalty;
  if (req.body.presence_penalty !== undefined) wbBody.presence_penalty = req.body.presence_penalty;
  if (req.body.seed !== undefined) wbBody.seed = req.body.seed;

  let lastErr = null;
  let usedAcct = null;

  for (let attempt = 0; attempt < accounts.length; attempt++) {
    let acct;
    try {
      acct = getRoundRobinAccount();
    } catch (e) {
      if (e instanceof PendingLogin) {
        await loginAccount(e.idx);
        acct = accounts[e.idx];
        if (acct.status !== 'active') continue;
      } else {
        lastErr = e;
        break;
      }
    }

    try {
      if (stream) {
        let started = false;
        let reasoningBuffer = '';
        await chatCompletion(acct.accessToken, acct.userInfo.sub, wbBody, (chunk) => {
          if (!started) {
            setAccountHeaders(res, acct);
            res.setHeader('Content-Type', 'text/event-stream');
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Connection', 'keep-alive');
            res.flushHeaders();
            usedAcct = acct;
            started = true;
          }
          const choice = chunk.choices?.[0];
          const delta = choice?.delta;
          const fr = choice?.finish_reason;
          // 缓冲 reasoning_content 逐字 token，合并为一条发送
          if (delta?.reasoning_content && !delta?.content) {
            reasoningBuffer += delta.reasoning_content;
            return;
          }
          // 遇到 content 或 finish_reason 时，先 flush 缓冲的 reasoning
          if (reasoningBuffer) {
            const flushChunk = {
              id: chunk.id, object: 'chat.completion.chunk', created: chunk.created, model: MODEL_PREFIX + (chunk.model || ''),
              choices: [{ index: choice?.index ?? 0, delta: { reasoning_content: reasoningBuffer }, finish_reason: null }],
            };
            res.write(`data: ${JSON.stringify(flushChunk)}\n\n`);
            reasoningBuffer = '';
          }
          const cleanedDelta = cleanDelta(delta);
          if (!Object.keys(cleanedDelta).length && !fr) return;
          const openaiChunk = {
            id: chunk.id,
            object: 'chat.completion.chunk',
            created: chunk.created,
            model: MODEL_PREFIX + (chunk.model || ''),
            choices: chunk.choices.map(c => ({
              index: c.index,
              delta: cleanDelta(c.delta),
              finish_reason: c.finish_reason || null,
            })),
          };
          res.write(`data: ${JSON.stringify(openaiChunk)}\n\n`);
        });
        if (started) {
          res.write('data: [DONE]\n\n');
          res.end();
        } else {
          // No SSE data at all — fallback to error
          throw new Error('Empty response');
        }
      } else {
        let resultId = '';
        let resultModel = '';
        let resultCreated = 0;
        let usage = null;
        const choiceStates = {};

        await chatCompletion(acct.accessToken, acct.userInfo.sub, wbBody, (chunk) => {
          if (chunk.id) resultId = chunk.id;
          if (chunk.model) resultModel = chunk.model;
          if (chunk.created) resultCreated = chunk.created;
          if (chunk.usage) usage = chunk.usage;
          for (const choice of chunk.choices || []) {
            const idx = choice.index ?? 0;
            if (!choiceStates[idx]) {
              choiceStates[idx] = { content: '', toolCalls: {}, finishReason: null };
            }
            const st = choiceStates[idx];
            const d = choice.delta || {};
            if (d.content) st.content += d.content;
            if (choice.finish_reason) st.finishReason = choice.finish_reason;
            if (d.tool_calls) {
              for (const tc of d.tool_calls) {
                const ti = tc.index ?? 0;
                if (!st.toolCalls[ti]) st.toolCalls[ti] = { id: '', type: 'function', function: { name: '', arguments: '' } };
                if (tc.id) st.toolCalls[ti].id = tc.id;
                if (tc.type) st.toolCalls[ti].type = tc.type;
                if (tc.function) {
                  if (tc.function.name) st.toolCalls[ti].function.name += tc.function.name;
                  if (tc.function.arguments) st.toolCalls[ti].function.arguments += tc.function.arguments;
                }
              }
            }
          }
        });

        usedAcct = acct;
        const cs = choiceStates[0] || { content: '', toolCalls: {} };
        const msg = { role: 'assistant', content: cs.content || null };
        const toolCalls = Object.values(cs.toolCalls).filter(tc => tc.id);
        if (toolCalls.length) msg.tool_calls = toolCalls;
        res.json({
          id: resultId,
          object: 'chat.completion',
          created: resultCreated,
          model: MODEL_PREFIX + resultModel,
          choices: [{
            index: 0,
            message: msg,
            finish_reason: cs.finishReason || 'stop',
          }],
          usage: usage,
        });
      }
      return; // success
    } catch (err) {
      lastErr = err;
      // 400 = 请求参数问题（如缺少system prompt），不是账号问题，不标记error
      if (err.message.includes('status 400')) {
        const match = err.message.match(/:\s*(\{.*\})$/);
        if (match) {
          try {
            const body = JSON.parse(match[1]);
            if (body.msg === 'Parse message failed: 11101:invalid request') {
              lastErr = new Error('请求被拒绝，某些账号需要 system prompt。请检查 messages 中是否包含 system 角色消息');
            }
          } catch {}
        }
      } else {
        acct.status = 'error';
        acct.error = err.message;
      }
      if (stream && res.headersSent) break;
      console.error(`[account #${acct.index}] error, trying next:`, err.message);
    }
  }

  // All attempts exhausted
  if (stream) {
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();
    }
    res.write(`data: ${JSON.stringify({ error: { message: lastErr ? lastErr.message : 'All accounts unavailable' } })}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
  } else {
    res.status(500).json({ error: { message: lastErr ? lastErr.message : 'All accounts unavailable' } });
  }
});

// --- Public ---

app.get('/', (req, res) => res.send('helloworld'));

// --- Admin (protected by basic auth) ---

app.get('/admin', basicAuth, (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Account Manager</title>
<style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f5f5f5; padding: 24px; color: #333; }
h1 { font-size: 20px; margin-bottom: 16px; }
.toolbar { margin-bottom: 16px; }
.btn { display: inline-flex; align-items: center; gap: 6px; padding: 8px 16px; border: none; border-radius: 6px; font-size: 14px; cursor: pointer; color: #fff; }
.btn-primary { background: #1677ff; }
.btn-primary:hover { background: #4096ff; }
.btn-primary:disabled { background: #a0c4ff; cursor: not-allowed; }
.btn-sm { padding: 4px 10px; font-size: 12px; }
.btn-success { background: #52c41a; }
.btn-success:hover { background: #73d13d; }
table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 4px rgba(0,0,0,.08); }
th, td { padding: 10px 14px; text-align: left; border-bottom: 1px solid #f0f0f0; font-size: 13px; }
th { background: #fafafa; font-weight: 600; color: #666; white-space: nowrap; }
.status { display: inline-flex; align-items: center; gap: 4px; }
.status-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
.status-active .status-dot { background: #52c41a; }
.status-error .status-dot { background: #ff4d4f; }
.status-pending .status-dot { background: #faad14; }
.error-msg { color: #ff4d4f; font-size: 12px; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.usage-bar { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.usage-bar-track { flex: 1; height: 6px; background: #f0f0f0; border-radius: 3px; overflow: hidden; min-width: 80px; }
.usage-bar-fill { height: 100%; background: #52c41a; border-radius: 3px; transition: width .3s; }
.usage-bar-fill.high { background: #faad14; }
.usage-bar-fill.full { background: #ff4d4f; }
.empty { text-align: center; color: #999; padding: 40px; font-size: 14px; }
.spin { display: inline-block; animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
</head>
<body>
<h1>Account Manager</h1>
<div class="toolbar">
  <button class="btn btn-primary" id="refreshAll" onclick="refreshAll()">Refresh All</button>
</div>
<table>
<thead><tr>
  <th>#</th>
  <th>Type</th>
  <th>Status</th>
  <th>Enabled</th>
  <th>Username</th>
  <th>Email</th>
  <th>Plan</th>
  <th>Usage</th>
  <th>Cycle</th>
  <th>Models</th>
  <th>Action</th>
</tr></thead>
<tbody id="tbody"><tr><td class="empty" colspan="11">Loading...</td></tr></tbody>
</table>
<script>
async function fetchAccounts() {
  const r = await fetch('/api/accounts');
  return r.json();
}
async function refreshAccount(idx) {
  const btn = document.querySelector('button[data-idx="' + idx + '"]');
  if (btn) { btn.disabled = true; btn.textContent = '...'; }
  await fetch('/api/accounts/' + idx + '/refresh', { method: 'POST' });
  await render();
}
async function refreshAll() {
  const btn = document.getElementById('refreshAll');
  btn.disabled = true;
  btn.innerHTML = '<span class="spin">\\u27f3</span> Refreshing...';
  await fetch('/api/accounts/refresh', { method: 'POST' });
  await render();
  btn.disabled = false;
  btn.textContent = 'Refresh All';
}
async function checkAccount(idx) {
  const span = document.getElementById('models-' + idx);
  span.innerHTML = '<span class="spin">\\u27f3</span>';
  try {
    const r = await fetch('/api/accounts/' + idx + '/check', { method: 'POST' });
    const data = await r.json();
    if (data.ok) {
      span.innerHTML = '<span style="color:#52c41a">ok</span>';
    } else {
      span.innerHTML = '<span style="color:#ff4d4f" title="' + (data.error || '').replace(/"/g,'&quot;') + '">fail</span>';
    }
  } catch (e) {
    span.innerHTML = '<span style="color:#ff4d4f">fail</span>';
  }
}
function usageBar(used, total) {
  const pct = total > 0 ? Math.min(used / total * 100, 100) : 0;
  let cls = '';
  if (pct > 90) cls = 'full';
  else if (pct > 70) cls = 'high';
  return '<div class="usage-bar"><span>' + used + '</span><div class="usage-bar-track"><div class="usage-bar-fill ' + cls + '" style="width:' + pct.toFixed(0) + '%"></div></div><span>' + total + '</span></div>';
}
async function render() {
  const list = await fetchAccounts();
  const tbody = document.getElementById('tbody');
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td class="empty" colspan="11">No accounts configured</td></tr>';
    return;
  }
  tbody.innerHTML = list.map(a => {
    const sc = 'status-' + a.status;
    const st = { active: 'Active', pending: 'Pending', error: 'Error' }[a.status] || a.status;
    const u = a.userInfo || {};
    const p = a.plan || {};
    const planName = p.name ? p.name.replace(/^CodeBuddy /, '') : '-';
    const bar = p.capacityTotal ? usageBar(p.capacityUsed, p.capacityTotal) : '-';
    const cycle = p.cycleStart ? p.cycleStart.split(' ')[0] + ' ~ ' + p.cycleEnd.split(' ')[0] : '-';
    return '<tr><td>' + a.index + '</td>'
      + '<td>' + a.type + '</td>'
      + '<td class="' + sc + '"><span class="status"><span class="status-dot"></span>' + st + '</span>' + (a.error ? '<div class="error-msg" title="' + a.error.replace(/"/g,'&quot;') + '">' + a.error.replace(/"/g,'&quot;') + '</div>' : '') + '</td>'
      + '<td>' + (a.enabled ? '<span style="color:#52c41a">on</span>' : '<span style="color:#999">off</span>') + '</td>'
      + '<td>' + (u.preferred_username || '-') + '</td>'
      + '<td>' + (u.email || '-') + '</td>'
      + '<td style="max-width:200px;white-space:normal">' + planName + '</td>'
      + '<td>' + bar + '</td>'
      + '<td style="font-size:12px;white-space:nowrap">' + cycle + '</td>'
      + '<td><span id="models-' + a.index + '">-</span></td>'
      + '<td><button class="btn btn-success btn-sm" data-idx="' + a.index + '" onclick="refreshAccount(' + a.index + ')">Refresh</button>'
      + ' <button class="btn btn-primary btn-sm" onclick="checkAccount(' + a.index + ')">Check</button></td></tr>';
  }).join('');
}
render();
</script>
</body>
</html>`);
});

app.listen(PORT, () => {
  console.log(`OpenAI-compatible proxy running on http://localhost:${PORT}`);
});
