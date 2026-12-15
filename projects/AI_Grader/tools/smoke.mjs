/**
 * AI Grader 冒烟验收：无头 Chrome 走一遍完整管线。
 * - 本地托管模式（server/config.local.json 存在）：验证登录门 / 错误密码拦截 /
 *   未登录 401 / 模型列表拉取 / 真实 API 连通，再跑演示管线。
 * - 本地 BYOK 模式：验证本地默认配置 / 同源代理 / 真实 API 连通，再跑演示管线。
 * 用法: node projects/AI_Grader/tools/smoke.mjs
 * 依赖: 本机 Chrome（可用 CHROME_PATH 覆盖）、可访问 CDN 的网络。
 * 截图落在仓库 .screenshots/ai-grader/（gitignored）。退出码 0 = 通过。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import url from 'node:url';
import { createAppServer } from './serve.mjs';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '../../..');
const SHOTS = path.join(ROOT, '.screenshots', 'ai-grader');
const PORT = 8123;
const CDP_PORT = 9334;
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const server = createAppServer();
await new Promise(r => server.listen(PORT, '127.0.0.1', r));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-grader-smoke-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu',
  '--window-size=1440,900', 'about:blank'
], { stdio: 'ignore' });

async function findTarget() {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
      const page = list.find(t => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* 尚未就绪 */ }
    await sleep(250);
  }
  throw new Error('Chrome CDP 未就绪');
}

const ws = new WebSocket(await findTarget());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let idc = 0;
const pending = new Map();
const consoleErrors = [];
ws.onmessage = (evt) => {
  const msg = JSON.parse(evt.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    consoleErrors.push('exception: ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    consoleErrors.push('console.error: ' + msg.params.args.map(a => a.value ?? a.description ?? '').join(' '));
  }
};
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++idc;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'eval error');
  return r.result.value;
}

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
fs.mkdirSync(SHOTS, { recursive: true });
async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOTS, name), Buffer.from(data, 'base64'));
}
async function waitFor(expr, tries = 60, gap = 500) {
  for (let i = 0; i < tries; i++) {
    if (await evalJs(expr)) return true;
    await sleep(gap);
  }
  return false;
}

try {
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  await sleep(1500);

  let deps = false;
  for (let i = 0; i < 60; i++) {
    deps = await evalJs(`Boolean(window.AIG && window.pdfjsLib && window.PDFLib && window.MathJax && window.MathJax.typesetPromise && window.html2canvas)`);
    if (deps) break;
    await sleep(500);
  }
  check('CDN 依赖与应用脚本加载', deps);
  if (!deps) throw new Error('依赖未加载，终止');
  await evalJs(`window.AIG.ai.ready.then(() => true)`);
  const mode = await evalJs(`window.AIG.ai.mode()`);
  console.log('模式: ' + mode);

  if (mode === 'hosted') {
    /* ---- 服务端鉴权负例（Node 侧，无 Cookie） ---- */
    const noAuth = await fetch(`http://127.0.0.1:${PORT}/api/grader/models`);
    check('未登录访问模型列表被拦截 (401)', noAuth.status === 401, 'HTTP ' + noAuth.status);
    const noChat = await fetch(`http://127.0.0.1:${PORT}/api/grader/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}'
    });
    check('未登录调用批改被拦截 (401)', noChat.status === 401, 'HTTP ' + noChat.status);
    const badLogin = await fetch(`http://127.0.0.1:${PORT}/api/grader/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Lawrence', password: 'wrong-password' })
    });
    check('错误密码被拒绝 (401)', badLogin.status === 401, 'HTTP ' + badLogin.status);

    /* ---- 浏览器登录流程 ---- */
    check('未登录时显示登录门', await evalJs(`!document.getElementById('loginOverlay').hidden`));
    await shot('00-login.png');
    const creds = JSON.parse(fs.readFileSync(path.join(ROOT, 'projects/AI_Grader/server/config.local.json'), 'utf8'));
    await evalJs(`(() => {
      document.getElementById('loginUser').value = ${JSON.stringify(creds.username)};
      document.getElementById('loginPass').value = ${JSON.stringify(creds.password)};
      document.getElementById('loginForm').requestSubmit();
      return true;
    })()`);
    const loggedIn = await waitFor(`document.getElementById('loginOverlay').hidden && !document.getElementById('hostedBar').hidden`);
    check('正确账号登录成功', loggedIn);
    if (!loggedIn) throw new Error('登录失败，终止');
    const modelsLoaded = await waitFor(`document.querySelectorAll('#cfgModelSelect option').length > 1`);
    const modelCount = await evalJs(`document.querySelectorAll('#cfgModelSelect option').length - 1`);
    check('登录后自动拉取模型列表', modelsLoaded, modelCount + ' 个模型');
    const modelVal = await evalJs(`document.getElementById('cfgModelSelect').value`);
    check('下拉框正确显示并选中模型', Boolean(modelVal), modelVal);

    /* ---- 自定义接口覆盖（换其它家的模型的权利） ---- */
    const creds2 = JSON.parse(fs.readFileSync(path.join(ROOT, 'projects/AI_Grader/server/config.local.json'), 'utf8'));
    await evalJs(`(() => {
      const s = document.getElementById('cfgSource');
      s.value = 'custom';
      s.dispatchEvent(new Event('change'));
      return true;
    })()`);
    check('切换自定义接口后显示地址/Key 输入', await evalJs(`!document.getElementById('cfgFields').hidden`));
    await evalJs(`(() => {
      document.getElementById('cfgBase').value = ${JSON.stringify(creds2.baseUrl)};
      document.getElementById('cfgKey').value = ${JSON.stringify(creds2.apiKey)};
      document.getElementById('cfgBase').dispatchEvent(new Event('input'));
      document.getElementById('cfgKey').dispatchEvent(new Event('input'));
      document.getElementById('btnQueryModels').click();
      return true;
    })()`);
    const customModels = await waitFor(`document.getElementById('modelQueryMsg').textContent.includes('已载入下拉列表')`);
    check('自定义接口经服务器代理查询模型成功', customModels);
    /* SSRF 防护：内网/元数据地址必须被拒（Node 侧登录取 HttpOnly Cookie） */
    const loginResp = await fetch(`http://127.0.0.1:${PORT}/api/grader/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: creds2.username, password: creds2.password })
    });
    const jar = (loginResp.headers.get('set-cookie') || '').split(';')[0];
    const ssrf = await fetch(`http://127.0.0.1:${PORT}/api/grader/models`, {
      headers: { Cookie: jar, 'x-upstream-base': 'https://127.0.0.1:8787' }
    });
    check('SSRF 防护拒绝内网上游 (400)', ssrf.status === 400, 'HTTP ' + ssrf.status);
    const ssrf2 = await fetch(`http://127.0.0.1:${PORT}/api/grader/models`, {
      headers: { Cookie: jar, 'x-upstream-base': 'https://169.254.169.254/latest' }
    });
    check('SSRF 防护拒绝云元数据 (400)', ssrf2.status === 400, 'HTTP ' + ssrf2.status);
    /* 切回托管默认 */
    await evalJs(`(() => {
      const s = document.getElementById('cfgSource');
      s.value = 'server';
      s.dispatchEvent(new Event('change'));
      return true;
    })()`);
    await waitFor(`document.getElementById('cfgModelSelect').value !== ''`);
    check('切回服务器托管默认', await evalJs(`document.getElementById('cfgFields').hidden`));
  } else {
    const localCfg = await evalJs(`(() => ({
      has: window.AIG.ai.hasLocalDefaults(),
      base: document.getElementById('cfgBase').value,
      model: document.getElementById('cfgModelSelect').value,
      key: Boolean(document.getElementById('cfgKey').value)
    }))()`);
    if (localCfg.has) {
      check('本地默认配置已自动载入', localCfg.base.includes('token-plan') && localCfg.key, localCfg.base);
    }
    check('同源 LLM 代理已启用', await evalJs(`window.AIG.ai.proxyAvailable()`) === true);
  }

  /* ---- 真实 API 连通（两种模式都测） ---- */
  await evalJs(`document.getElementById('btnTestApi').click(); true`);
  let apiMsg = '';
  for (let i = 0; i < 60; i++) {
    apiMsg = await evalJs(`document.getElementById('testApiMsg').textContent`);
    if (/连接正常|失败/.test(apiMsg)) break;
    await sleep(500);
  }
  check('真实 API 连通', /连接正常/.test(apiMsg), apiMsg.slice(0, 60));

  /* ---- 设计探针（登录门关闭后） ---- */
  const design = await evalJs(`(() => {
    const cs = el => getComputedStyle(el);
    const visible = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const cta = [...document.querySelectorAll('button,a')].filter(el => visible(el) && cs(el).backgroundColor === 'rgb(228, 184, 99)');
    const glass = [...document.querySelectorAll('.glass')].filter(visible);
    const blur = el => parseFloat(((cs(el).backdropFilter || cs(el).webkitBackdropFilter || '').match(/blur\\(([^)]+)\\)/) || [])[1]) || 0;
    const badGlass = glass.filter(el => blur(el) < 24).length;
    return { ctaCount: cta.length, glassCount: glass.length, badGlass, orbs: document.querySelectorAll('.night-stage__orb').length };
  })()`);
  check('唯一实心香槟金 CTA', design.ctaCount === 1, `count=${design.ctaCount}`);
  check('玻璃面板模糊 ≥24px', design.badGlass === 0, `glass=${design.glassCount}, bad=${design.badGlass}`);
  check('光源层三光斑存在', design.orbs === 3);
  await shot('01-top.png');

  /* ---- 公式栅格化对齐回归：分数分子/分母必须水平居中、垂直分离 ---- */
  const align = await evalJs(`(async () => {
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:-9000px;top:0;width:300px;background:#fff;padding:20px;font-size:40px;color:#000;';
    el.textContent = '$' + String.fromCharCode(92) + 'frac{1}{2}$';
    document.body.appendChild(el);
    await MathJax.typesetPromise([el]);
    const canvas = await html2canvas(el, { scale: 1, backgroundColor: '#fff', logging: false });
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    const data = ctx.getImageData(0, 0, w, h).data;
    const rows = [];
    for (let y = 0; y < h; y++) {
      let minX = w, maxX = -1, count = 0;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (data[i] < 128) { count++; if (x < minX) minX = x; if (x > maxX) maxX = x; }
      }
      rows.push({ count, minX, maxX });
    }
    let barY = -1, barW = 0;
    rows.forEach((r, y) => {
      const span = r.count ? r.maxX - r.minX + 1 : 0;
      if (r.count > 20 && span > barW && r.count / span > 0.9) { barW = span; barY = y; }
    });
    if (barY < 0) { el.remove(); return { ok: false, reason: 'no fraction bar found' }; }
    function center(y0, y1) {
      let minX = w, maxX = -1, any = false;
      for (let y = y0; y < y1; y++) {
        const r = rows[y];
        if (r.count) { any = true; if (r.minX < minX) minX = r.minX; if (r.maxX > maxX) maxX = r.maxX; }
      }
      return any ? (minX + maxX) / 2 : null;
    }
    const num = center(0, barY - 2), den = center(barY + 3, h);
    el.remove();
    if (num == null || den == null) return { ok: false, reason: 'numerator/denominator ink missing', barY };
    const dx = Math.abs(num - den);
    return { ok: dx <= 3, dx: Math.round(dx * 10) / 10, barY };
  })()`);
  check('分数栅格化对齐（中心偏差 ≤3px）', align.ok, JSON.stringify(align));

  /* ---- 行内流回归：展示型公式不得把句子撕成竖排 ---- */
  const flow = await evalJs(`(async () => {
    const B = String.fromCharCode(92);
    const stage = document.getElementById('sheetStage');
    const sheet = document.createElement('div');
    sheet.className = 'grade-sheet';
    sheet.style.height = '1200px';
    sheet.innerHTML = '<div class="gs-point ok"><div class="gs-point-head"><span class="gs-desc">解 $$' + B + 'frac{dx}{d' + B + 'theta}=0$$ 得 $' + B + 'theta$ 与 $P$ 坐标</span></div></div>';
    stage.appendChild(sheet);
    await MathJax.typesetPromise([sheet]);
    const conts = [...sheet.querySelectorAll('mjx-container')];
    const allInline = conts.length > 0 && conts.every(c => getComputedStyle(c).display === 'inline-block');
    const desc = sheet.querySelector('.gs-desc');
    const tops = new Set();
    [...desc.childNodes].forEach(n => {
      if (n.nodeType !== 3 || !n.textContent.trim()) return;
      const range = document.createRange();
      range.selectNodeContents(n);
      [...range.getClientRects()].filter(r => r.width > 0).forEach(r => tops.add(Math.round(r.top / 8)));
    });
    const lines = tops.size;
    sheet.remove();
    return { allInline, lines, n: conts.length };
  })()`);
  check('展示型公式强制行内（句子不断行）', flow.allInline && flow.lines <= 2, JSON.stringify(flow));

  /* ---- 行距回归：解析页行高必须给公式留足空间 ---- */
  const spacing = await evalJs(`(() => {
    const el = document.createElement('div');
    el.className = 'grade-sheet';
    el.innerHTML = '<div class="gs-sec err"><span class="gs-body">x</span></div>';
    document.getElementById('sheetStage').appendChild(el);
    const lh = parseFloat(getComputedStyle(el.querySelector('.gs-sec')).lineHeight);
    const va = getComputedStyle(el).lineHeight;
    el.remove();
    return { secLh: lh, sheetLh: parseFloat(va) };
  })()`);
  check('解析页行距 ≥1.9 倍字号', spacing.secLh >= 26 && spacing.sheetLh >= 28, JSON.stringify(spacing));
  const stamped = await evalJs(`[...document.querySelectorAll('link[href^="styles.css"],script[src^="js/"]')].every(e => (e.href || e.src).includes('?v='))`);
  check('应用资源带版本戳（防缓存旧版）', stamped);

  /* ---- 截断回归：超长内容必须跨页续排，任何解析页不得溢出 ---- */
  await evalJs(`(() => {
    window.__overflow = [];
    const orig = window.html2canvas;
    window.html2canvas = function(node, opts) {
      if (node.classList && node.classList.contains('grade-sheet')) {
        window.__overflow.push(node.scrollHeight - node.clientHeight);
      }
      return orig(node, opts);
    };
    return true;
  })()`);
  const tall = await evalJs(`(async () => {
    const long = '錯'.repeat(1200);
    const g = { questions: [{ id: 'Q1', title: '超长题', points: [{
      id: 'Q1-1', desc: '评分点', maxScore: 2, awarded: 0, correct: false, page: 1, mark: { x: .8, y: .2 },
      error: long, approach: long, correction: long
    }] }], summary: '' };
    const sheets = await AIG.sheets.buildSheets(g, [{ w: 595, h: 842 }]);
    return { count: sheets[0].length, overflow: window.__overflow.slice() };
  })()`);
  check('超长内容自动分页且零截断', tall.count >= 2 && tall.overflow.every(o => o <= 2), JSON.stringify(tall));

  /* ---- 一点一框回归：放得下时每个评分点只有一个方格（三段同框） ---- */
  const oneCard = await evalJs(`(async () => {
    window.__cards = [];
    const orig = window.html2canvas;
    window.html2canvas = function(node, opts) {
      if (node.classList && node.classList.contains('grade-sheet')) {
        window.__cards.push(node.querySelectorAll('.gs-point').length);
      }
      return orig(node, opts);
    };
    const g = { questions: [{ id: 'Q1', title: 't', points: [
      { id: 'Q1-1', desc: 'a', maxScore: 1, awarded: 0, correct: false, page: 1, mark: { x: .8, y: .2 }, error: 'e', approach: 'a', correction: 'c' },
      { id: 'Q1-2', desc: 'b', maxScore: 1, awarded: 1, correct: true, page: 1, mark: { x: .8, y: .3 }, error: '', approach: '', correction: '' }
    ] }], summary: '' };
    const sheets = await AIG.sheets.buildSheets(g, [{ w: 595, h: 842 }]);
    return { sheets: sheets[0].length, cards: window.__cards.slice() };
  })()`);
  check('一点一框（错误分析/思路/订正同框）', oneCard.sheets === 1 && oneCard.cards[0] === 2, JSON.stringify(oneCard));

  /* ---- 批量图片上传：3 张乱序命名图片 → 自然排序合成 3 页 PDF ---- */
  await evalJs(`(async () => {
    function makeImage(label, w, h) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#111'; ctx.font = 'bold 120px sans-serif';
      ctx.fillText(label, 60, 180);
      return new Promise(res => c.toBlob(b => res(b), 'image/png'));
    }
    const names = ['IMG_10.png', 'IMG_2.png', 'IMG_1.png'];
    const dt = new DataTransfer();
    for (const n of names) {
      const blob = await makeImage(n, 800, 1100);
      dt.items.add(new File([blob], n, { type: 'image/png' }));
    }
    const input = document.getElementById('fileAnswer');
    input.files = dt.files;
    input.dispatchEvent(new Event('change'));
    return true;
  })()`);
  const imgReady = await waitFor(`(() => {
    const info = document.getElementById('infoAnswer');
    return info.classList.contains('show') && document.querySelectorAll('#thumbsAnswer img').length === 3;
  })()`);
  check('批量图片合成 3 页并显示预览', imgReady);
  await evalJs(`window.scrollTo(0, document.getElementById('infoAnswer').offsetTop - 300); true`);
  await waitFor(`[...document.querySelectorAll('#thumbsAnswer img')].every(i => i.naturalWidth > 0)`);
  const imgMeta = await evalJs(`(() => ({
    name: document.querySelector('#infoAnswer .name').textContent,
    meta: document.querySelector('#infoAnswer .meta').textContent,
    thumbsLoaded: [...document.querySelectorAll('#thumbsAnswer img')].every(i => i.naturalWidth > 0)
  }))()`);
  check('图片作答命名与计数正确', /等3张图片\.pdf$/.test(imgMeta.name) && /3 张图片/.test(imgMeta.meta) && imgMeta.thumbsLoaded, imgMeta.name + ' · ' + imgMeta.meta);
  const natOk = await evalJs(`['IMG_10','IMG_2','IMG_1'].sort(window.AIG.pdfio.naturalCompare).join(',') === 'IMG_1,IMG_2,IMG_10'`);
  check('文件名自然排序（IMG_2 在 IMG_10 前）', natOk);

  /* ---- 可选：图片输入的真实批改端到端（node smoke.mjs --real） ---- */
  if (process.argv.includes('--real')) {
    await evalJs(`(async () => {
      const c = document.createElement('canvas');
      c.width = 1000; c.height = 700;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1000, 700);
      ctx.fillStyle = '#111'; ctx.font = 'bold 36px sans-serif';
      ctx.fillText('Q1. y = x^2. Given dx/dt = 2, find dy/dt at x = 3.', 60, 100);
      ctx.font = '32px sans-serif';
      ctx.fillText('Student work: dy/dt = 2x dx/dt,', 60, 200);
      ctx.fillText('so dy/dt = 2 x 3 x 2 = 12.', 60, 260);
      ctx.font = 'bold 36px sans-serif';
      ctx.fillText("Q2. Differentiate f(x) = x^3, evaluate f'(2).", 60, 380);
      ctx.font = '32px sans-serif';
      ctx.fillText("Student work: f'(x) = 3x^2, f'(2) = 3 x 2 = 6.", 60, 460);
      const blob = await new Promise(res => c.toBlob(res, 'image/png'));
      const dt = new DataTransfer();
      dt.items.add(new File([blob], 'answer.png', { type: 'image/png' }));
      const input = document.getElementById('fileAnswer');
      input.files = dt.files;
      input.dispatchEvent(new Event('change'));
      return true;
    })()`);
    await waitFor(`document.querySelectorAll('#thumbsAnswer img').length === 1 && !document.getElementById('btnStart').disabled`);
    await evalJs(`document.getElementById('btnStart').click(); true`);
    let realOutcome = null;
    for (let i = 0; i < 480; i++) {
      realOutcome = await evalJs(`(() => {
        const vis = id => getComputedStyle(document.getElementById(id)).display !== 'none';
        if (vis('errorCard')) return { state: 'error', msg: document.getElementById('errorMsg').textContent };
        if (vis('resultCard') && document.querySelectorAll('#previewGrid .pv').length > 0) return { state: 'done' };
        return { state: 'running' };
      })()`);
      if (realOutcome.state !== 'running') break;
      await sleep(500);
    }
    check('图片输入真实批改端到端', realOutcome?.state === 'done', realOutcome?.msg || '');
    if (realOutcome?.state === 'done') {
      const realRes = await evalJs(`(() => ({
        pages: document.querySelectorAll('#previewGrid .pv').length,
        rate: document.getElementById('rateNum').textContent,
        log: document.getElementById('logBox').textContent
      }))()`);
      check('真实批改产出含解析页（≥2 页）', realRes.pages >= 2, realRes.pages + ' 页, 得分率 ' + realRes.rate);
      check('真实批改日志含打勾记录', /个勾/.test(realRes.log));
      await shot('04-real-image-grading.png');
    }
  }

  /* ---- 演示管线 ---- */
  await evalJs(`document.getElementById('btnDemo').click(); true`);
  let outcome = null;
  for (let i = 0; i < 240; i++) {
    outcome = await evalJs(`(() => {
      const vis = id => getComputedStyle(document.getElementById(id)).display !== 'none';
      if (vis('errorCard')) return { state: 'error', msg: document.getElementById('errorMsg').textContent };
      if (vis('resultCard')) return { state: 'done' };
      return { state: 'running', label: document.getElementById('progressLabel').textContent };
    })()`);
    if (outcome.state !== 'running') break;
    await sleep(500);
  }
  check('演示管线跑通（无错误卡）', outcome?.state === 'done', outcome?.state === 'error' ? outcome.msg : outcome?.label);
  if (outcome?.state !== 'done') throw new Error('管线未完成，终止');

  await waitFor(`(() => {
    const cells = [...document.querySelectorAll('#previewGrid .pv')];
    return cells.length > 0 && cells.every(c => c.querySelector('img')?.naturalWidth > 0);
  })()`);
  const result = await evalJs(`(() => {
    const cells = [...document.querySelectorAll('#previewGrid .pv')];
    return {
      rate: document.getElementById('rateNum').textContent,
      earned: document.getElementById('scoreEarned').textContent,
      total: document.getElementById('scoreTotal').textContent,
      summary: document.getElementById('summaryText').textContent,
      pages: cells.length,
      sheets: cells.filter(c => c.classList.contains('sheet')).length,
      imgsLoaded: cells.filter(c => c.querySelector('img')?.naturalWidth > 0).length,
      log: document.getElementById('logBox').textContent
    };
  })()`);
  check('得分率 85.7%（6/7）', result.rate === '85.7%' && result.earned === '6' && result.total === '7', `${result.rate} ${result.earned}/${result.total}`);
  check('成品页序 = 2 原页 + 全部解析页', result.pages === 2 + result.sheets && result.sheets >= 2, `pages=${result.pages}, sheets=${result.sheets}`);
  check('成品预览全部渲染成功', result.pages > 0 && result.imgsLoaded === result.pages, `${result.imgsLoaded}/${result.pages}`);
  check('评语含得分率且无 LaTeX 残留', result.summary.includes('得分率') && !result.summary.includes('$') && !result.summary.includes('\\'));
  check('日志记录 6 个勾', /6 个勾/.test(result.log));

  await evalJs(`window.scrollTo(0, document.getElementById('resultCard').offsetTop - 20); true`);
  await sleep(600);
  await shot('02-result.png');

  await evalJs(`document.querySelector('#previewGrid .pv.sheet').click(); true`);
  await sleep(1500);
  const modal = await evalJs(`(() => {
    const m = document.getElementById('pageModal');
    const img = document.getElementById('modalImg');
    return { open: m.classList.contains('show'), loaded: img.naturalWidth > 0, cap: document.getElementById('modalCap').textContent };
  })()`);
  check('解析页大图模态可用', modal.open && modal.loaded, modal.cap);
  await shot('03-modal-sheet.png');
  await evalJs(`document.getElementById('modalClose').click(); true`);

  check('无页面 JS 异常', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
} catch (e) {
  check('冒烟流程异常', false, e.message);
} finally {
  ws.close();
  chrome.kill();
  server.close();
  for (let i = 0; i < 5; i++) {
    await sleep(600);
    try { fs.rmSync(profile, { recursive: true, force: true }); break; }
    catch { if (i === 4) console.log('（临时目录未清理：' + profile + '）'); }
  }
}

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过；截图: ${SHOTS}`);
process.exit(failed.length ? 1 : 0);