/**
 * 截图取图后的 DOM 事实核对：把每张截图对应路由的关键内容打出来，
 * 作为「截图里确实有这些内容」的文字证据（模型侧无法直接看图时使用）。
 * 用法：node tools/shot-evidence.mjs [baseUrl] [cdpUrl]
 */
const BASE = process.argv[2] || 'http://127.0.0.1:4321/projects/xingtu-library/index.html';
const CDP = process.argv[3] || 'http://127.0.0.1:9222';

const ROUTES = [
  ['01-overview', '#/'],
  ['02-subject-units', '#/subject/EDX-P1'],
  ['03-handout', '#/unit/EDX-P1/U8'],
  ['04-bank-markscheme', '#/bank/CIE-0580'],
  ['05-drill-generator', '#/drills/EDX-P1/U1'],
  ['06-book-reader', '#/book/EDX-P1/U1'],
  ['07-tmua', '#/tmua'],
  ['08-step-island', '#/step/poly'],
  ['09-interview', '#/interview/K'],
  ['10-papers', '#/papers'],
];

let ws, id = 0;
const pending = new Map();
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const mid = ++id; pending.set(mid, { res, rej });
  ws.send(JSON.stringify({ id: mid, method, params, ...(sessionId ? { sessionId } : {}) }));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

ws = new WebSocket((await (await fetch(CDP + '/json/version')).json()).webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
ws.onmessage = (e) => {
  const d = JSON.parse(e.data);
  if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); }
};

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
await send('Page.enable', {}, sessionId);
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);

const EXPR = `(() => {
  const q = (s, r) => Array.from((r || document).querySelectorAll(s));
  const txt = (el) => (el ? el.textContent.trim().replace(/\\s+/g, ' ').slice(0, 120) : '');
  const imgs = q('main img');
  const broken = imgs.filter(i => i.complete && i.naturalWidth === 0).length;
  const open = q('details.ans[open]');
  return JSON.stringify({
    h1: txt(document.querySelector('h1.pg')),
    sub: txt(document.querySelector('.sub')),
    cards: q('main .card').length,
    items: q('main .item, main .drill, main .district').length,
    rows: q('main table.list tbody tr').length,
    katex: q('.katex').length,
    displayMath: q('.katex-display').length,
    images: imgs.length, broken,
    nav: q('#nav .nav-i').length,
    pills: q('main .pill').length,
    detailsBlocks: q('details.ans').length,
    openDetails: open.length,
    openSummary: open.slice(0, 2).map(d => txt(d.querySelector('summary'))),
    firstText: txt(document.querySelector('main .item .prose, main .qtext, main .lead, main .q')),
    frame: q('iframe.frame').length,
    iframeTitle: (q('iframe.frame')[0] || {}).title || null,
    inputs: q('main input').length,
    buttons: q('main button').length,
  });
})()`;

console.log('截图内容核对（DOM 事实，非目视）\n' + '='.repeat(72));
let bad = 0;
for (const [name, hash] of ROUTES) {
  await send('Page.navigate', { url: BASE + hash }, sessionId);
  await sleep(3000);
  if (hash === '#/bank/CIE-0580') {
    await send('Runtime.evaluate', { expression: `[...document.querySelectorAll('#view details.ans')].slice(0,2).forEach(d=>d.open=true)` }, sessionId);
    await sleep(800);
  }
  const { result } = await send('Runtime.evaluate', { expression: EXPR, returnByValue: true }, sessionId);
  const o = JSON.parse(result.value);
  const empty = !o.h1 || (o.cards + o.items + o.rows + o.frame) === 0;
  if (empty || o.broken) bad++;
  console.log(`\n[${name}]  ${empty || o.broken ? '⚠ 需复核' : '✓ 有内容'}`);
  console.log(`  标题   ${o.h1}`);
  console.log(`  副标   ${o.sub.slice(0, 100)}`);
  console.log(`  结构   卡片 ${o.cards} · 条目 ${o.items} · 表格行 ${o.rows} · iframe ${o.frame}${o.iframeTitle ? ' (' + o.iframeTitle + ')' : ''} · 侧栏项 ${o.nav}`);
  console.log(`  公式   KaTeX 节点 ${o.katex}（其中独立公式 ${o.displayMath}）`);
  console.log(`  折叠块 details ${o.detailsBlocks}${o.openDetails ? ` · 已展开 ${o.openDetails}: ${JSON.stringify(o.openSummary)}` : ''}`);
  console.log(`  图片   ${o.images} 张，加载失败 ${o.broken}`);
  console.log(`  交互   输入框 ${o.inputs} · 按钮 ${o.buttons} · 标签 ${o.pills}`);
  console.log(`  正文   ${o.firstText.slice(0, 110)}`);
}
await send('Target.closeTarget', { targetId }).catch(() => {});
try { ws.close(); } catch (e) {}
console.log(`\n${bad ? bad + ' 张需复核' : '全部 10 张均有实际内容，无加载失败图片'}`);
process.exit(0);
