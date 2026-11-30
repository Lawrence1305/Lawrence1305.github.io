/**
 * 专项断言：qp / ms 数组里的截图必须渲染成 <img>，而不是留在文本里。
 * 跨科目筛选残留用「同一次加载内改 hash」模拟真实点击（reload 会清内存状态，测不出）。
 * 用法：node tools/check-figs.mjs [baseUrl] [cdpUrl]
 */
const BASE = process.argv[2] || 'http://127.0.0.1:4326/projects/xingtu-library/index.html';
const CDP = process.argv[3] || 'http://127.0.0.1:9224';
const TARGET = '23_10_QP_P1-Q3';
const WANT = 'Q03_p06.jpg';

let ws, id = 0;
const pending = new Map();
const send = (m, pr = {}, s) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method: m, params: pr, ...(s ? { sessionId: s } : {}) })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

ws = new WebSocket((await (await fetch(CDP + '/json/version')).json()).webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
ws.onmessage = (e) => { const d = JSON.parse(e.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } };

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
await send('Page.enable', {}, sessionId);
await send('Runtime.enable', {}, sessionId);
await send('Network.enable', {}, sessionId);
await send('Network.setCacheDisabled', { cacheDisabled: true }, sessionId); // 否则改完 app.js 仍可能命中旧脚本

const goto = async (hash, wait = 3400) => { await send('Page.navigate', { url: BASE + hash }, sessionId); await sleep(wait); };
// expr 是函数体：内部自己 return JSON.stringify(...)
const probe = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: `(() => { ${expr} })()`, returnByValue: true }, sessionId);
  if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
  const v = r.result.value;
  if (typeof v === 'string') {
    const t = v.trim();
    return t.startsWith('{') || t.startsWith('[') ? JSON.parse(t) : v;
  }
  return v;
};
const T = JSON.stringify(TARGET);

/* ---------- 1. 目标题的 qp 截图 ---------- */
await goto('#/bank/EDX-P1');
await probe(`const el=document.getElementById('bq'); el.value=${T}; el.dispatchEvent(new Event('input',{bubbles:true})); return 'ok';`);
await sleep(2400);
const a = await probe(`
  const art = document.getElementById(${T});
  if (!art) return JSON.stringify({found:false});
  const imgs = [...art.querySelectorAll('img')].map(i => ({src:i.getAttribute('src'), ok:i.complete && i.naturalWidth>0, w:i.naturalWidth}));
  return JSON.stringify({
    found: true, imgCount: imgs.length, imgs: imgs.slice(0,6),
    bareUrl: /https?:\\/\\/\\S+\\.(jpg|png|jpeg|webp|svg)/i.test(art.innerText),
    domainInText: art.innerText.includes('assets.aleveltoolbox.com'),
    details: [...art.querySelectorAll('details.ans > summary')].map(s => s.textContent.trim().slice(0,40)),
  });`);
console.log(`目标题 ${TARGET} / 期望图 ${WANT}\n` + '='.repeat(66));
console.log(`  <img> 数 : ${a.imgCount}`);
(a.imgs || []).forEach((i, n) => console.log(`    [${n}] ${i.ok ? '已加载' : '未加载'} ${i.w}px  ${(i.src || '').slice(0, 88)}`));
console.log(`  文本含裸链接 : ${a.bareUrl ? '✗ 有' : '✓ 无'}`);
console.log(`  文本含源站域名: ${a.domainInText ? '✗ 有' : '✓ 无'}`);
console.log(`  折叠块 : ${JSON.stringify(a.details)}`);

/* ---------- 2. 展开后 ms 扫描加载 ---------- */
await probe(`[...document.querySelectorAll('#view article.item')].slice(0,6).forEach(x=>x.querySelectorAll('details.ans').forEach(d=>{d.open=true})); return 'ok';`);
await sleep(5000);
const b = await probe(`
  const im = [...document.querySelectorAll('#view img')];
  const ok = im.filter(i => i.complete && i.naturalWidth > 0);
  return JSON.stringify({
    total: im.length, loaded: ok.length,
    broken: im.filter(i => i.complete && i.naturalWidth === 0).map(i => i.getAttribute('src')).slice(0,3),
    doc: document.querySelectorAll('.figs--doc img').length,
    local: ok.filter(i => (i.getAttribute('src')||'').startsWith('q/')).length,
    remote: ok.filter(i => (i.getAttribute('src')||'').startsWith('http')).length,
    sample: ok.slice(0,3).map(i => i.getAttribute('src').split('/').slice(-2).join('/') + '@' + i.naturalWidth),
  });`);
console.log('\n展开折叠块后（前 6 题）:');
console.log(`  img ${b.total} · 已加载 ${b.loaded} · 破损 ${b.broken.length} · 题面/评分扫描 ${b.doc} 张`);
console.log(`  来源: 本地 ${b.local} / 直链 ${b.remote}   样例 ${JSON.stringify(b.sample)}`);

/* ---------- 3. SPA 内切科目不应残留搜索词 ---------- */
await probe(`location.hash='#/bank/CIE-0580'; return 'ok';`);
await sleep(3400);
const c = await probe(`
  return JSON.stringify({
    hit: (document.getElementById('bhit')||{}).textContent,
    cards: document.querySelectorAll('#view article.item').length,
    q: (document.getElementById('bq')||{}).value,
    title: (document.querySelector('h1.pg')||{}).textContent,
  });`);
console.log('\nSPA 内切换科目后（未刷新页面）:');
console.log(`  页面 ${JSON.stringify(c.title)} · 命中 ${c.hit} · 渲染 ${c.cards} 张卡 · 搜索框 ${JSON.stringify(c.q)}`);

const pass = a.found && a.imgCount > 0 && !a.bareUrl && !a.domainInText
  && b.loaded > 0 && b.broken.length === 0
  && !c.q && Number(String(c.hit).replace(/,/g, '')) > 100;
console.log('\n结论:', pass
  ? `✓ qp/ms 按图片渲染（${b.local > 0 ? '本地镜像' : '源站直链'}）、展开即加载、无裸链接、切科筛选已重置`
  : '✗ 仍有问题，见上');
await send('Target.closeTarget', { targetId }).catch(() => {});
try { ws.close(); } catch (e) {}
process.exit(pass ? 0 : 1);
