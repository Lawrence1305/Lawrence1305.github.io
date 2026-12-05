# AI Grader 私密托管服务 · 部署说明

零依赖 Node 18+ 服务：账号密码登录 → HMAC 签名会话 Cookie（HttpOnly/Secure/SameSite=Lax）
→ 凭**服务器侧**密钥转发模型列表与批改请求。API Key 永远不下发浏览器。

## 端点（挂在 /api/grader 下）

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | /session | 否 | 托管状态 + 是否已登录 |
| POST | /login | 否 | {username,password}，10 次失败/10 分钟/IP 限流 |
| POST | /logout | 否 | 清除会话 |
| GET | /models | 需登录 | 上游 /models 透传 |
| POST | /chat | 需登录 | 上游 /chat/completions 透传（≤64MB，10 分钟超时） |

## 配置文件（仅存服务器，绝不入库）

`/mnt/ai-grader/config.json`（chmod 600），模板见 `config.example.json`：
`username / password / apiKey / baseUrl / secret（随机会话密钥）/ defaultModel / bind`。
`bind` 默认 `["127.0.0.1", "172.19.0.1"]`：后者是 docker `web` 网桥网关，
供 Caddy 容器 reverse_proxy 到达宿主机；网关绑定失败自动回退 0.0.0.0
（依赖云安全组只放行 80/443）。

## systemd（宿主机 Node ≥18）

```ini
# /etc/systemd/system/grader.service
[Unit]
Description=AI Grader private API
After=network.target docker.service

[Service]
ExecStart=/usr/bin/node /mnt/website/Lawrence1305.github.io/projects/AI_Grader/server/grader-server.mjs --config /mnt/ai-grader/config.json
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

```bash
systemctl daemon-reload && systemctl enable --now grader
```

## Caddy（容器，Caddyfile 在 /mnt/caddy/Caddyfile）

在最后的 `handle { root … }` 之前插入：

```caddyfile
handle /api/grader/* {
	reverse_proxy 172.19.0.1:8787 {
		header_up X-Forwarded-For {remote_host}
	}
}
```

```bash
docker exec caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker exec caddy caddy reload --config /etc/caddy/Caddyfile
```

Caddyfile 站点块内还应有（防浏览器缓存旧版前端）：

```caddyfile
@graderAssets path /projects/AI_Grader/*
header @graderAssets Cache-Control "no-store"
```

**每次改前端后**： bump `index.html` 里 `?v=` 版本戳（双保险），再 pull + build。

## 验证

```bash
curl -s https://ylawrence.top/api/grader/session          # {"hosted":true,"loggedIn":false,...}
curl -s -X POST https://ylawrence.top/api/grader/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"…","password":"…"}' -c /tmp/g.jar      # 成功 Set-Cookie
curl -s https://ylawrence.top/api/grader/models -b /tmp/g.jar   # 模型列表
curl -s https://ylawrence.top/api/grader/models               # 401
```

## 前端如何识别

页面启动时探测 `/api/grader/session`：
- 返回 `hosted:true` → 私密托管模式（隐藏自填接口/Key，未登录弹登录门，请求走 `/api/grader/*`）；
- 404（GitHub Pages / 纯静态）→ 回退 BYOK 模式（用户自填 API，或本地 `tools/serve.mjs` 同源代理）。

本地全链路验证：把 `config.local.json`（gitignored）放进本目录，
`node tools/serve.mjs` 即挂载同一套 API；`node tools/smoke.mjs` 自动走托管模式验收。