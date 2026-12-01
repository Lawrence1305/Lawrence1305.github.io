/**
 * AI Grader 私密托管服务 · 生产入口（零依赖，Node 18+）。
 *
 * 用法: node grader-server.mjs --config /mnt/ai-grader/config.json [--port 8787]
 * 配置文件仅存服务器（chmod 600），含账号密码 / API Key / 会话密钥，绝不入库。
 *
 * 监听地址默认 127.0.0.1 与 docker 网桥网关（供 Caddy 容器 reverse_proxy），
 * 网关地址绑定失败时回退 0.0.0.0（依赖云安全组只放行 80/443）。
 */
import http from 'node:http';
import fs from 'node:fs';
import { createGraderApi } from './grader-core.mjs';

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const configPath = arg('config', '/mnt/ai-grader/config.json');
const port = Number(arg('port', '8787'));
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const handle = createGraderApi(config);

function handler(req, res) {
  const pathname = req.url.split('?')[0];
  if (pathname.startsWith('/api/grader')) {
    handle(req, res, pathname).catch((e) => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: String(e && e.message || e) }));
      }
    });
    return;
  }
  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ error: 'not found' }));
}

const binds = Array.isArray(config.bind) && config.bind.length ? config.bind : ['127.0.0.1', '172.19.0.1'];
const servers = [];
let fallbackDone = false;
function listen(host) {
  const s = http.createServer(handler);
  s.on('error', (e) => {
    console.error(`[grader] 绑定 ${host}:${port} 失败：${e.code || e.message}`);
    if (e.code === 'EADDRNOTAVAIL' && host !== '0.0.0.0' && !fallbackDone) {
      fallbackDone = true;
      console.warn('[grader] 回退绑定 0.0.0.0（请确认安全组未放行该端口）');
      listen('0.0.0.0');
    }
  });
  s.listen(port, host, () => console.log(`[grader] listening on ${host}:${port}`));
  servers.push(s);
}
binds.forEach(listen);
process.on('SIGTERM', () => { servers.forEach((s) => s.close()); process.exit(0); });