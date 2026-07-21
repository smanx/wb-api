```
fetch("https://www.workbuddy.ai/console/login/enterprise?state=f3269a3c-44b7-47b1-98ce-dd85d46f4e58", {
  "headers": {
    "accept": "application/json, text/plain, */*",
    "accept-language": "zh-CN,zh;q=0.9,en;q=0.8,en-GB;q=0.7,en-US;q=0.6",
    "priority": "u=1, i",
    "sec-ch-ua": "\"Not;A=Brand\";v=\"8\", \"Chromium\";v=\"150\", \"Microsoft Edge\";v=\"150\"",
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": "\"Windows\"",
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin",
    "traceparent": "00-3aece3491b9e0b99fb8d6d609f052762-0fd612d4a2495d73-01",
    "x-device-token": "v3:AoXzy4SF88uE41/B6PNetzFMJ2ilQhk3DoRCLH+vmEb5hR8YHBGtP+nnOv3wgBX3BGpOPNJwk5aZK3Wq8klT6uvwPeYkKM61+CriiIt9MwB4Ieib4KHazdAViLoQieJu7J9NqtvfGtN6wCwsWW5E6qIt6Vg6taSYgxJ0bISl94FZix3kyBsCvlz87jLhdzG0O/n9uCIdum8OabAz4+OkLwR7QCO10QAgwxqnTw/ogJ6T6rvj5JGD/aKTVXCvGw5Nw+SkwJ9k73H4ZgDFf8HhrpdrYGlSs6c9QfKWd2qFmMJTqKscHKsDRFZPFpW6HMAExh7v1xh+23wLa4PkjG8fWmzYYCK2Z63KFNkeaumb2Vb5RkAoUQ/VYwqi4SClNXtfxiFFbii48F4XDhkSinEtCFF+O6mmZGXx+M9iuG3CbpQ4vM/cnSx72cTvEfuYcALyAhkWauvjld9GSZmkVhyoPxVf6PHaTaPFgdhK0fyAWSacBeaazVXrEfRr1T1kZDtBkakY17DN51ycVk8eR8mv/GxMnjykWWiMqT029n/iVzNx#0#SgamDzrxCFFNeYmMksjJqhYHggjsAbfyNVipqycZjIFfuL7feBwMDGbS/ier+ZmjPmVVNt9Q1zKDsMj8WfQkV5rziZP3nl62jWEUx+bV/ZUeCBykUyMMe4jvl8U95g2fsdFyDcZxL48jKPuZY1Qh3IOqQtPsnjfzGpAS75xzVTVoYYOOwl/mSU3KDLGxAV+IVvh9jQ9PKGQlJoB4vKQNzMiNDhPsa4ebbjFOPLPV+59aI+XDZTZXikGDLZs9QncMG1VYns0ZHXwNiOOt3/BZHUWMMIv4a8PZnIbK22rxIfcKkGItwZ0wRaoxQ/CT+vY7dopa3pi9YrEr1vlCVVVo3iSKHQkUbgXaWjTSEgiCZsB8ifn3KyPfQPb1kDIVl5KogxZKipjocOnIMwbcjIUH6aLxdoqnMPu2UQGRlYVeOVzK//NSVt488xSSVq3EeK7GpWB6duAoWXzVV+YLz3U8rg==",
    "x-domain": "www.workbuddy.ai",
    "x-product-code": "workbuddy-ai"
  },
  "referrer": "https://www.workbuddy.ai/login/started?platform=workbuddy-ai&state=f3269a3c-44b7-47b1-98ce-dd85d46f4e57",
  "body": null,
  "method": "POST",
  "mode": "cors",
  "credentials": "include"
});

```

```
{
    "code": 0,
    "msg": "OK",
    "requestId": "5b481628-c971-4fda-806e-d29bf549dd6b",
    "data": {
        "accessToken": "eyJhbGciOiJSUzI1NiIsInR5cCIgOiAiSldUIiwia2lkIiA6ICJXVzhVVkZuS0lNSnl3cFdQWjBEWTZxeE9LQ2dpcVVjNXN3RHBkVjM1UUV3In0.eyJleHAiOjE4MTYxNTkyNzUsImlhdCI6MTc4NDY1ODg3OSwiYXV0aF90aW1lIjoxNzg0NjIzMjc1LCJqdGkiOiJkOWUxODI0MC05ODk5LTQ3ZjUtOWI5YS1mOTNjMmYyYWM0MTgiLCJpc3MiOiJodHRwczovL3d3dy53b3JrYnVkZHkuYWkvYXV0aC9yZWFsbXMvY29waWxvdCIsImF1ZCI6ImFjY291bnQiLCJzdWIiOiJmZmNlYzM3Yi05Nzc0LTRlZWMtYjhlNy1lN2NmNGExMTdjZjEiLCJ0eXAiOiJCZWFyZXIiLCJhenAiOiJjb25zb2xlIiwic2lkIjoiYTg2MTJmNmItY2VhNi00ZjQzLThlOTItNzY0ZGZmMjRkYjA2IiwiYWNyIjoiMCIsImFsbG93ZWQtb3JpZ2lucyI6WyIqIl0sInJlYWxtX2FjY2VzcyI6eyJyb2xlcyI6WyJkZWZhdWx0LXJvbGVzIiwib2ZmbGluZV9hY2Nlc3MiLCJ1bWFfYXV0aG9yaXphdGlvbiJdfSwicmVzb3VyY2VfYWNjZXNzIjp7ImFjY291bnQiOnsicm9sZXMiOlsibWFuYWdlLWFjY291bnQiLCJtYW5hZ2UtYWNjb3VudC1saW5rcyIsInZpZXctcHJvZmlsZSJdfX0sInNjb3BlIjoib3BlbmlkIHByb2ZpbGUgb2ZmbGluZV9hY2Nlc3MgZW1haWwiLCJlbWFpbF92ZXJpZmllZCI6dHJ1ZSwicHJlZmVycmVkX3VzZXJuYW1lIjoic21hbngiLCJlbWFpbCI6IjQ5NzcwNDU2OEBxcS5jb20ifQ.myPoyxC8KddlPq8GyQFnTQBQXWTjSIL2LJ2rktV6I1EKTKAHm7xoH_mAML3FYfxJpmN1TtR6MqCItsvGsq6IzfHsDI0nXHxk7zQKkq1ltanVFNwq4Aemx0BJP9RuXteG8iz1HyPWq2iYhoqgvgSRrRdPPbgdSr27lWwZ3SzJ16flRnN0TwfTh3x2w2TiPaKFGisAbtMmusp5h8eyYLDO64dyxJMZBg7jUFwGKE6Kok1HFnKMzBNzLymcyOlOzWxEivbtNel-m48ZGqIKiIS120LUQSMQZKwECyqzPcvVsLxX8as2O0FTNpqjw-qWVmCcuPhvB41EjQgN5isfRvWunQ",
        "expiresIn": 31500396,
        "refreshExpiresIn": 31500396,
        "refreshToken": "eyJhbGciOiJIUzUxMiIsInR5cCIgOiAiSldUIiwia2lkIiA6ICJjMWM0OWU5Yi0wYWU2LTQyMWMtOTVmOS05ODdiMDk4NjljNTUifQ.eyJleHAiOjE4MTYxNTkyNzUsImlhdCI6MTc4NDY1ODg3OSwianRpIjoiMDNlZWRmMzQtZGY1Ni00ZjI0LTgxMDQtZDIyYTA3NjE2NzAzIiwiaXNzIjoiaHR0cHM6Ly93d3cud29ya2J1ZGR5LmFpL2F1dGgvcmVhbG1zL2NvcGlsb3QiLCJhdWQiOiJodHRwczovL3d3dy53b3JrYnVkZHkuYWkvYXV0aC9yZWFsbXMvY29waWxvdCIsInN1YiI6ImZmY2VjMzdiLTk3NzQtNGVlYy1iOGU3LWU3Y2Y0YTExN2NmMSIsInR5cCI6Ik9mZmxpbmUiLCJhenAiOiJjb25zb2xlIiwic2lkIjoiYTg2MTJmNmItY2VhNi00ZjQzLThlOTItNzY0ZGZmMjRkYjA2Iiwic2NvcGUiOiJvcGVuaWQgYWNyIHByb2ZpbGUgYmFzaWMgd2ViLW9yaWdpbnMgcm9sZXMgb2ZmbGluZV9hY2Nlc3MgZW1haWwifQ.yt-RJSt84Nle0EPj8NEgoNGmB_Chubm9vki8APpGTg-na9AONp_FRKlTtfIAvx1Uu_k0rvyQWuAL8J_Zv6tybw",
        "tokenType": "Bearer",
        "sessionState": "a8612f6b-cea6-4f43-8e92-764dff24db06",
        "scope": "openid profile offline_access email"
    }
}

```