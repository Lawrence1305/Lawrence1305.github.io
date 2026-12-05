/**
 * AI Grader 本地开发服务：静态页面 + 同源 LLM 代理。
 *
 * 为什么需要代理：部分 OpenAI 兼容端点（如阿里云 Token Plan 专属端点）
 * 不返回任何 CORS 头，浏览器直连必然 "Failed to fetch"。
 * 本服务只监听 127.0.0.1，把 /llm-proxy 的请求原样转发到 x-target-url
 * 指定的 https 端点（服务端转发不受 CORS 约束），页面因此走同源请求。
 *
 * 用法: node projects/AI_Grader/tools/serve.mjs [port]
 * 应用检测到 /llm-proxy/ping 可用时自动改走代理；纯静态部署时自动回退直连。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { createGraderApi } from '../server/grader-core.mjs';

const APP = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');

/* 可选：本地托管模式（server/config.local.json，gitignored）。
   存在时挂载 /api/grader/*，与生产 grader-server.mjs 同一套实现，
   便于本地验证登录门 / 模型列表 / 服务器持钥转发。 */
let graderHandle = null;
try {
  const localCfg = JSON.parse(fs.readFileSync(path.join(APP, 'server', 'config.local.json'), 'utf8'));
  graderHandle = createGraderApi(localCfg);
  console.log('[serve] 本地托管模式已启用（server/config.local.json）');
} catch { /* 文件不存在或无效 → 纯本地 BYOK 模式 */ }

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.md': 'text/plain; charset=utf-8', '.ico': 'image/x-icon'
};

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

async function handleProxy(req, res) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      'Access-Control-Allow-Headers': 'content-type, authorization, x-target-url',
      'Access-Control-Max-Age': '600'
    });
    res.end();
    return;
  }
  const target = req.headers['x-target-url'];
  if (!target || !/^https:\/\//i.test(String(target))) {
    sendJson(res, 400, { error: '缺少合法的 x-target-url（必须 https）' });
    return;
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  const headers = { 'Content-Type': req.headers['content-type'] || 'application/json' };
  if (req.headers.authorization) headers.Authorization = req.headers.authorization;
  const t = Number(req.headers['x-timeout-ms']);
  const timeoutMs = isFinite(t) && t > 0 ? Math.min(Math.max(t, 30000), 1800000) : 600000;
  try {
    const upstream = await fetch(String(target), {
      method: req.method === 'GET' ? 'GET' : 'POST',
      headers,
      body: req.method === 'GET' ? undefined : body,
      signal: AbortSignal.timeout(timeoutMs)
    });
    const respBody = Buffer.from(await upstream.arrayBuffer());
    res.writeHead(upstream.status, {
      'Content-Type': upstream.headers.get('content-type') || 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store'
    });
    res.end(respBody);
  } catch (e) {
    const aborted = e && (e.name === 'AbortError' || e.name === 'TimeoutError');
    sendJson(res, aborted ? 504 : 502, {
      error: (aborted ? '代理转发超时：' : '代理转发失败：') + (e && e.message ? e.message : e)
    });
  }
}

function serveStatic(req, res) {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.join(APP, p);
  if (!file.startsWith(APP) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('not found');
    return;
  }
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': 'no-store'
  });
  fs.createReadStream(file).pipe(res);
}

export function createAppServer() {
  return http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    if (graderHandle && p.startsWith('/api/grader')) {
      graderHandle(req, res, p).catch(e => sendJson(res, 500, { error: String(e && e.message || e) }));
      return;
    }
    if (p === '/llm-proxy/ping') {
      sendJson(res, 200, { ok: true, proxy: 'ai-grader' });
      return;
    }
    if (p === '/llm-proxy') {
      handleProxy(req, res).catch(e => sendJson(res, 500, { error: String(e && e.message || e) }));
      return;
    }
    serveStatic(req, res);
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === url.fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.argv[2]) || 8123;
  createAppServer().listen(port, '127.0.0.1', () => {
    console.log(`AI Grader 本地服务（含同源 LLM 代理）: http://127.0.0.1:${port}/`);
  });
}