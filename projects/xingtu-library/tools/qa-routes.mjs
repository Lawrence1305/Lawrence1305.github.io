/**
 * 路由级浏览器验收：把资料库的每个视图都真实渲染一遍，
 * 收集未捕获异常、console.error 与加载失败的资源。
 *
 * 前置：起一个带 CDP 的无头 Chrome
 *   chrome --headless=new --remote-debugging-port=9333 --user-data-dir=<tmp> about:blank
 * 用法：
 *   node tools/qa-routes.mjs [baseUrl] [cdpUrl]
 * 退出码 0 = 全部路由干净
 */
const BASE = process.argv[2] || 'http://127.0.0.1:4322/projects/xingtu-library/index.html';
const CDP = process.argv[3] || 'http://127.0.0.1:9333';
const WAIT = Number(process.argv[4] || 2200);

const ROUTES = [
  '#/', '#/subjects',
  '#/subject/EDX-P1', '#/subject/CIE-0580', '#/subject/CIE-P1', '#/subject/EDX-D1',
  '#/unit/EDX-P1/U1', '#/unit/CIE-0580/U7', '#/unit/CIE-P1/U5', '#/unit/EDX-S3/U4',
  '#/bank/EDX-P1', '#/bank/CIE-0580/U2', '#/bank/CIE-P1',
  '#/challenge/EDX-P1', '#/challenge/CIE-P1/U1',
  '#/drills/EDX-P1/U1', '#/drills/CIE-0606/U3',
  '#/books', '#/book/EDX-P1/U1', '#/book/PEIYOU/U1', '#/book/TMUA/U1', '#/book/STEP/U1',
  '#/tmua', '#/tmua/g/param', '#/tmua/m/mock1', '#/tmua/m/oct2026a',
  '#/step', '#/step/poly', '#/step/asc_calc',
  '#/interview', '#/interview/N', '#/interview/G',
  '#/papers', '#/papers/CIE-0580',
  '#/docs', '#/docs?tab=guide', '#/docs?tab=facts',
  '#/about', '#/search/二次',
];

let ws, id = 0;
const pending = new Map();
const events = [];
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const mid = ++id;
  pending.set(mid, { res, rej });
  ws.send(JSON.stringify({ id: mid, method, params, ...(sessionId ? { sessionId } : {}) }));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const list = await (await fetch(CDP + '/json/list')).json();
const browser = await (await fetch(CDP + '/json/version')).json();
ws = new WebSocket(browser.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); return; }
  if (d.method) events.push(d);
};

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
await send('Runtime.enable', {}, sessionId);
await send('Log.enable', {}, sessionId);
await send('Page.enable', {}, sessionId);
await send('Network.enable', {}, sessionId);

const problems = [];
let pass = 0;
for (const r of ROUTES) {
  events.length = 0;
  const url = BASE + r;
  await send('Page.navigate', { url }, sessionId);
  await sleep(WAIT);
  // 等一等懒加载的分块
  await sleep(600);
  const { scrollHeight, clientHeight, glass, katex, imgs, dead } = await send('Runtime.evaluate', {
    expression: `(() => { const v = document.getElementById('view');
      const bad = Array.from(document.images).filter(i => i.complete && i.naturalWidth === 0)
        .map(i => i.getAttribute('src')).slice(0, 6);
      return JSON.stringify({ scrollHeight: document.documentElement.scrollHeight,
        clientHeight: document.documentElement.clientHeight,
        glass: document.querySelectorAll('.glass').length,
        katex: document.querySelectorAll('.katex').length,
        imgs: document.images.length, dead: bad }); })()`,
    returnByValue: true,
  }, sessionId).then((r) => JSON.parse(r.result.value));
  const errs = [];
  const bad = [];
  for (const e of events) {
    if (e.method === 'Runtime.exceptionThrown') {
      const d = e.params.exceptionDetails;
      errs.push(d.exception?.description?.split('\n')[0] || d.text);
    }
    if (e.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(e.params.type)) {
      const t = (e.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      if (!/character metrics/.test(t)) errs.push('console.' + e.params.type + ': ' + t.slice(0, 160));
    }
    if (e.method === 'Network.loadingFailed') bad.push(e.params.errorText + ' ' + (e.params.request?.url || '').slice(-70));
    if (e.method === 'Network.responseReceived' && e.params.response.status >= 400) {
      const u = e.params.response.url;
      if (!/favicon/.test(u)) bad.push(e.params.response.status + ' ' + u.slice(-70));
    }
  }
  const uniqErr = [...new Set(errs)];
  const uniqBad = [...new Set(bad)];
  const thin = scrollHeight < clientHeight + 120;
  if (uniqErr.length || uniqBad.length || dead.length) {
    problems.push({ route: r, errs: uniqErr, bad: uniqBad, dead, thin });
    console.log(`FAIL ${r}  (异常 ${uniqErr.length} · 资源 ${uniqBad.length} · 破图 ${dead.length})`);
    uniqErr.slice(0, 5).forEach((x) => console.log('   · ' + String(x).slice(0, 220)));
    uniqBad.slice(0, 5).forEach((x) => console.log('   · ' + String(x).slice(0, 220)));
    dead.slice(0, 5).forEach((x) => console.log('   · broken img ' + String(x).slice(0, 160)));
  } else {
    pass++;
    console.log(`ok   ${r}  [glass ${glass} · katex ${katex} · imgs ${imgs}]${thin ? '  ⚠ 内容较少，确认是否为预期' : ''}`);
  }
}
console.log(`\n合计 ${ROUTES.length} 条路由，干净 ${pass}，有问题 ${problems.length}`);
await send('Target.closeTarget', { targetId }).catch(() => {});
process.exit(problems.length ? 1 : 0);
