/**
 * AI Grader 私密托管 API（零依赖，Node 18+）。
 *
 * 职责：账号密码登录 → HMAC 签名会话 Cookie → 凭服务器侧密钥转发
 * 模型列表 / 聊天请求。API Key 永远不下发浏览器。
 *
 * 端点（均挂在 /api/grader 下）：
 *   GET  session  托管状态 + 是否已登录
 *   POST login    {username,password} → Set-Cookie
 *   POST logout   清除会话
 *   GET  models   （需登录）上游 /models 透传
 *   POST chat     （需登录）上游 /chat/completions 透传
 *
 * 配置（仅存服务器，绝不入库）：
 *   { username, password, apiKey, baseUrl, secret, defaultModel?, bind? }
 */
import crypto from 'node:crypto';

const COOKIE = 'grader_session';
const MAX_CHAT_BODY = 64 * 1024 * 1024;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_FAILS = 10;

function json(res, code, obj, extraHeaders) {
  const body = JSON.stringify(obj);
  res.writeHead(code, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  }, extraHeaders || {}));
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sign(payloadB64, secret) {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

function makeToken(username, secret, ttlHours) {
  const payload = Buffer.from(JSON.stringify({
    u: username,
    exp: Date.now() + (ttlHours || 168) * 3600 * 1000
  })).toString('base64url');
  return payload + '.' + sign(payload, secret);
}

function verifyToken(token, secret) {
  if (!token || typeof token !== 'string') return null;
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const payloadB64 = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expect = sign(payloadB64, secret);
  const a = Buffer.from(sig);
  const b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload.u || typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    return payload;
  } catch { return null; }
}

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie || '';
  raw.split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

function clientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

export function createGraderApi(config) {
  if (!config || !config.username || !config.password || !config.apiKey || !config.baseUrl || !config.secret) {
    throw new Error('grader config 缺少 username/password/apiKey/baseUrl/secret');
  }
  const base = String(config.baseUrl).replace(/\/+$/, '');
  const ttlHours = Number(config.sessionTtlHours) || 168;
  const loginFails = new Map();

  function rateLimited(ip) {
    const rec = loginFails.get(ip);
    if (!rec) return false;
    if (Date.now() - rec.first > LOGIN_WINDOW_MS) { loginFails.delete(ip); return false; }
    return rec.n >= LOGIN_MAX_FAILS;
  }
  function noteFail(ip) {
    const rec = loginFails.get(ip);
    if (!rec || Date.now() - rec.first > LOGIN_WINDOW_MS) loginFails.set(ip, { n: 1, first: Date.now() });
    else rec.n += 1;
  }

  function authed(req) {
    return verifyToken(parseCookies(req)[COOKIE], config.secret);
  }

  /** 自定义上游白名单校验：仅 https 公网地址，阻断内网/回环/元数据（SSRF 防护） */
  function isPublicHttps(raw) {
    let u;
    try { u = new URL(String(raw)); } catch { return false; }
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.lan')) return false;
    if (h.includes(':')) return false; // IPv6 字面量一律拒绝
    if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
      const [a, b] = h.split('.').map(Number);
      if (a === 0 || a === 10 || a === 127 ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 169 && b === 254) ||
        (a === 100 && b >= 64 && b <= 127)) return false;
    }
    return true;
  }

  /**
   * 解析本次请求的上游：默认服务器配置的接口+密钥；
   * 已登录用户可用 x-upstream-base 头覆盖为其它家的接口，
   * 并自带 Authorization（自定义 Key）。覆盖地址必须为 https 公网。
   */
  function resolveUpstream(req) {
    const override = req.headers['x-upstream-base'];
    if (!override) return { base, auth: 'Bearer ' + config.apiKey, error: null };
    const ob = String(override).trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
    if (!isPublicHttps(ob)) return { base: null, auth: null, error: '自定义接口地址不合法：需 https 公网地址' };
    return {
      base: ob,
      auth: req.headers.authorization || ('Bearer ' + config.apiKey),
      error: null
    };
  }

  /** 上游超时跟随客户端 x-timeout-ms（默认 10 分钟，上限 30 分钟），
      避免大试卷批改时服务器先于浏览器掐断连接 */
  function upstreamTimeoutMs(req) {
    const t = Number(req.headers['x-timeout-ms']);
    if (!isFinite(t) || t <= 0) return 600000;
    return Math.min(Math.max(t, 30000), 1800000);
  }

  async function upstream(up, pathname, init, timeoutMs) {
    const headers = Object.assign({ Authorization: up.auth }, (init && init.headers) || {});
    return fetch(up.base + pathname, Object.assign({
      headers,
      signal: AbortSignal.timeout(timeoutMs || 600000)
    }, init, { headers }));
  }

  /** 处理 /api/grader/*；返回 true 表示已处理 */
  return async function handle(req, res, pathname) {
    const route = pathname.replace(/^\/api\/grader/, '') || '/';

    if (route === '/session' && req.method === 'GET') {
      const sess = authed(req);
      json(res, 200, {
        hosted: true,
        loggedIn: Boolean(sess),
        username: sess ? sess.u : null,
        baseUrl: base,
        defaultModel: config.defaultModel || ''
      });
      return true;
    }

    if (route === '/login' && req.method === 'POST') {
      const ip = clientIp(req);
      if (rateLimited(ip)) { json(res, 429, { error: '尝试过于频繁，请 10 分钟后再试' }); return true; }
      let body;
      try { body = JSON.parse((await readBody(req, 4096)).toString('utf8')); }
      catch { json(res, 400, { error: '请求体不是合法 JSON' }); return true; }
      const u = String(body.username || '');
      const p = String(body.password || '');
      const h = (s) => crypto.createHash('sha256').update(s).digest();
      const okU = crypto.timingSafeEqual(h(u), h(String(config.username)));
      const okP = crypto.timingSafeEqual(h(p), h(String(config.password)));
      if (!okU || !okP) {
        noteFail(ip);
        json(res, 401, { error: '账号或密码错误' });
        return true;
      }
      loginFails.delete(ip);
      const token = makeToken(config.username, config.secret, ttlHours);
      json(res, 200, { ok: true, username: config.username }, {
        'Set-Cookie': `${COOKIE}=${token}; Path=/; Max-Age=${ttlHours * 3600}; HttpOnly; Secure; SameSite=Lax`
      });
      return true;
    }

    if (route === '/logout' && req.method === 'POST') {
      json(res, 200, { ok: true }, {
        'Set-Cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`
      });
      return true;
    }

    if (route === '/models' && req.method === 'GET') {
      if (!authed(req)) { json(res, 401, { error: '未登录' }); return true; }
      const up = resolveUpstream(req);
      if (up.error) { json(res, 400, { error: up.error }); return true; }
      try {
        const r = await upstream(up, '/models', null, upstreamTimeoutMs(req));
        const text = await r.text();
        res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'application/json', 'Cache-Control': 'no-store' });
        res.end(text);
      } catch (e) {
        json(res, 502, { error: '模型列表查询失败：' + (e && e.message ? e.message : e) });
      }
      return true;
    }

    if (route === '/chat' && req.method === 'POST') {
      if (!authed(req)) { json(res, 401, { error: '未登录' }); return true; }
      const up = resolveUpstream(req);
      if (up.error) { json(res, 400, { error: up.error }); return true; }
      let body;
      try { body = await readBody(req, MAX_CHAT_BODY); }
      catch { json(res, 413, { error: '请求体过大' }); return true; }
      const t0 = Date.now();
      const tms = upstreamTimeoutMs(req);
      try {
        const r = await upstream(up, '/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body
        }, tms);
        const respBody = Buffer.from(await r.arrayBuffer());
        console.log('[grader] chat ' + r.status + ' ' + ((Date.now() - t0) / 1000).toFixed(1) + 's ' + (body.length / 1048576).toFixed(1) + 'MB model=' + (JSON.parse(body.toString('utf8')).model || '?'));
        res.writeHead(r.status, {
          'Content-Type': r.headers.get('content-type') || 'application/json',
          'Cache-Control': 'no-store'
        });
        res.end(respBody);
      } catch (e) {
        const aborted = e && (e.name === 'AbortError' || e.name === 'TimeoutError');
        console.error('[grader] chat FAIL ' + ((Date.now() - t0) / 1000).toFixed(1) + 's ' + (aborted ? 'timeout(' + tms + 'ms)' : String(e && e.message || e)));
        json(res, aborted ? 504 : 502, { error: (aborted ? '上游超时（' + Math.round(tms / 1000) + ' 秒）：' : '上游转发失败：') + (e && e.message ? e.message : e) });
      }
      return true;
    }

    json(res, 404, { error: 'unknown grader route: ' + route });
    return true;
  };
}