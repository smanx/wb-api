process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const https = require('https');
const crypto = require('crypto');

const BASE_HOST = 'www.workbuddy.ai';

const BROWSER_CIPHERS = [
  'TLS_AES_128_GCM_SHA256',
  'TLS_AES_256_GCM_SHA384',
  'TLS_CHACHA20_POLY1305_SHA256',
  'ECDHE-ECDSA-AES128-GCM-SHA256',
  'ECDHE-RSA-AES128-GCM-SHA256',
  'ECDHE-ECDSA-AES256-GCM-SHA384',
  'ECDHE-RSA-AES256-GCM-SHA384',
  'ECDHE-ECDSA-CHACHA20-POLY1305',
  'ECDHE-RSA-CHACHA20-POLY1305',
  'ECDHE-ECDSA-AES128-SHA256',
  'ECDHE-RSA-AES128-SHA256',
  'ECDHE-ECDSA-AES256-SHA384',
  'ECDHE-RSA-AES256-SHA384',
].join(':');

const tlsAgent = new https.Agent({
  ciphers: BROWSER_CIPHERS,
  ecdhCurve: 'prime256v1:secp384r1:secp521r1:x25519',
  secureOptions: crypto.constants.SSL_OP_NO_SSLv2 | crypto.constants.SSL_OP_NO_SSLv3 | crypto.constants.SSL_OP_NO_TLSv1 | crypto.constants.SSL_OP_NO_TLSv1_1,
  honorCipherOrder: true,
});

function uid() {
  return crypto.randomUUID();
}

function decodeJwtPayload(token) {
  try {
    const payload = token.split('.')[1];
    const decoded = Buffer.from(payload, 'base64url').toString('utf-8');
    return JSON.parse(decoded);
  } catch {
    return {};
  }
}

function request(method, path, headers, body) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: BASE_HOST,
      path: path,
      method: method,
      headers: headers,
      agent: tlsAgent,
    };
    const req = https.request(options, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf-8');
        resolve({ status: res.statusCode, headers: res.headers, body: raw });
      });
    });
    req.on('error', reject);
    req.setNoDelay(true);
    if (body) req.write(body);
    req.end();
  });
}

async function refreshAccessToken(refreshToken) {
  const headers = {
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    'X-Domain': 'www.workbuddy.ai',
    'X-Refresh-Token': refreshToken,
    'X-Auth-Refresh-Source': 'plugin',
    'X-Product': 'SaaS',
    'X-Request-ID': uid(),
    'User-Agent': 'WorkBuddy/5.2.7 WorkBuddy/5.2.7 CLI/2.106.4',
  };
  const res = await request('POST', '/v2/plugin/auth/token/refresh', headers, '{}');
  const data = JSON.parse(res.body);
  if (data.code !== 0) throw new Error(`Token refresh failed: ${data.msg}`);
  return data.data;
}

async function getModels(accessToken, userId) {
  const headers = {
    'Accept': 'application/json, text/plain, */*',
    'Authorization': `Bearer ${accessToken}`,
    'X-Requested-With': 'XMLHttpRequest',
    'X-Domain': 'www.workbuddy.ai',
    'X-Product': 'SaaS',
    'X-Request-ID': uid(),
    'X-User-Id': userId,
    'User-Agent': 'WorkBuddy/5.2.7 WorkBuddy/5.2.7 CLI/2.106.4',
  };
  const res = await request('GET', '/v3/config', headers, null);
  const data = JSON.parse(res.body);
  if (data.code !== 0) throw new Error(`Get models failed: ${data.msg}`);
  return data.data;
}

function chatCompletion(accessToken, userId, body, onChunk) {
  return new Promise((resolve, reject) => {
    const bodyStr = JSON.stringify(body);
    const requestId = uid();
    const conversationId = uid();
    const conversationRequestId = uid();
    const messageId = uid();
    const connectionId = uid();
    const traceId = requestId.replace(/-/g, '');
    const spanId = crypto.randomBytes(8).toString('hex');

    const headers = {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(bodyStr),
      'x-requested-with': 'XMLHttpRequest',
      'X-IDE-Type': 'WorkBuddy',
      'X-IDE-Name': 'WorkBuddy',
      'X-IDE-Version': '5.2.7',
      'X-Agent-Intent': 'craft',
      'X-Agent-Purpose': 'conversation',
      'X-Product': 'SaaS',
      'Authorization': `Bearer ${accessToken}`,
      'X-Domain': 'www.workbuddy.ai',
      'X-User-Id': userId,
      'X-Request-ID': requestId,
      'X-Conversation-ID': conversationId,
      'X-Conversation-Request-ID': conversationRequestId,
      'X-Conversation-Message-ID': messageId,
      'X-Private-Data': 'true',
      'x-codebuddy-request': '1',
      'acp-connection-id': connectionId,
      'traceparent': `00-${traceId}-${spanId}-01`,
      'b3': `${traceId}-${spanId}-1`,
      'X-B3-TraceId': traceId,
      'X-B3-ParentSpanId': spanId,
      'X-B3-SpanId': spanId,
      'X-B3-Sampled': '1',
      'X-Trace-ID': traceId,
      'User-Agent': 'WorkBuddy/5.2.7 WorkBuddy/5.2.7 CLI/2.106.4',
    };
    const options = {
      hostname: BASE_HOST,
      path: '/v2/chat/completions',
      method: 'POST',
      headers: headers,
      agent: tlsAgent,
    };
    const req = https.request(options, (res) => {
      if (res.statusCode !== 200) {
        let errBody = '';
        res.on('data', (chunk) => { errBody += chunk.toString('utf-8'); });
        res.on('end', () => {
          reject(new Error(`Chat API error (status ${res.statusCode}): ${errBody.slice(0, 500)}`));
        });
        return;
      }
      let buffer = '';
      res.on('data', (chunk) => {
        buffer += chunk.toString('utf-8');
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('data: ')) {
            const payload = trimmed.slice(6);
            if (payload === '[DONE]') continue;
            try {
              const parsed = JSON.parse(payload);
              if (parsed.error) {
                reject(new Error(parsed.error.message || JSON.stringify(parsed.error)));
                return;
              }
              onChunk(parsed);
            } catch { }
          }
        }
      });
      res.on('end', () => {
        if (buffer.trim()) {
          const trimmed = buffer.trim();
          if (trimmed.startsWith('data: ')) {
            const payload = trimmed.slice(6);
            if (payload !== '[DONE]') {
              try {
                const parsed = JSON.parse(payload);
                if (parsed.error) {
                  reject(new Error(parsed.error.message || JSON.stringify(parsed.error)));
                  return;
                }
                onChunk(parsed);
              } catch { }
            }
          }
        }
        resolve();
      });
    });
    req.on('error', reject);
    req.setNoDelay(true);
    req.write(bodyStr);
    req.end();
  });
}

async function cookieLogin(cookie, deviceToken) {
  const state = uid();
  const requestId = uid();
  const headers = {
    'accept': 'application/json, text/plain, */*',
    'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8,en-GB;q=0.7,en-US;q=0.6',
    'priority': 'u=1, i',
    'sec-ch-ua': '"Not;A=Brand";v="8", "Chromium";v="150", "Microsoft Edge";v="150"',
    'sec-ch-ua-mobile': '?0',
    'sec-ch-ua-platform': '"Windows"',
    'sec-fetch-dest': 'empty',
    'sec-fetch-mode': 'cors',
    'sec-fetch-site': 'same-origin',
    'Cookie': cookie,
    'X-Device-Token': deviceToken,
    'X-Domain': 'www.workbuddy.ai',
    'X-Product-Code': 'workbuddy-ai',
    'X-Request-ID': requestId,
    'traceparent': `00-${requestId.replace(/-/g, '')}-${crypto.randomBytes(8).toString('hex')}-01`,
    'Referer': `https://www.workbuddy.ai/login/started?platform=workbuddy-ai&state=${state}`,
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36 Edg/150.0.0.0',
    'Content-Length': '0',
  };
  const res = await request('POST', `/console/login/enterprise?state=${state}`, headers, null);
  let data;
  try {
    data = JSON.parse(res.body);
  } catch {
    throw new Error(`Cookie login failed (status ${res.status}): response is not JSON, body preview: ${res.body.slice(0, 200)}`);
  }
  if (data.code !== 0) throw new Error(`Cookie login failed (status ${res.status}): ${data.msg}`);
  return data.data;
}

async function getUsage(cookie) {
  const body = JSON.stringify({
    PageNumber: 1,
    PageSize: 200,
    ProductCode: 'p_tcaca',
    Status: [0, 3],
  });
  const headers = {
    'accept': 'application/json, text/plain, */*',
    'content-type': 'application/json',
    'Cookie': cookie,
    'Referer': 'https://www.workbuddy.ai/profile/usage',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36 Edg/150.0.0.0',
  };
  const res = await request('POST', '/billing/meter/get-user-resource', headers, body);
  const data = JSON.parse(res.body);
  if (data.code !== 0) throw new Error(`Get usage failed: ${data.msg}`);
  return data.data.Response.Data;
}

module.exports = { refreshAccessToken, getModels, chatCompletion, decodeJwtPayload, cookieLogin, getUsage };
