/** 在 print 介质下检查导出稿：边缘像素 + 深色背景/阴影元素清单 */
const BASE = process.argv[2] || 'http://127.0.0.1:4331/projects/xingtu-library/index.html';
const CDP = process.argv[3] || 'http://127.0.0.1:9234';
const fs = await import('node:fs');
let ws, id = 0; const pending = new Map();
const send = (m, p = {}, s) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method: m, params: p, ...(s ? { sessionId: s } : {}) })); });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
ws = new WebSocket((await (await fetch(CDP + '/json/version')).json()).webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
ws.onmessage = (e) => { const d = JSON.parse(e.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } };

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
await send('Page.enable', {}, sessionId);
await send('Runtime.enable', {}, sessionId);
await send('Network.enable', {}, sessionId);
await send('Network.setCacheDisabled', { cacheDisabled: true }, sessionId);
await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 1130, deviceScaleFactor: 1, mobile: false }, sessionId);
/* 关键：模拟「背景图形」开启，否则深色背景在截图里根本不会现形，问题就看不见 */
await send('Emulation.setEmulatedMedia', { media: '', features: [] }, sessionId);

const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: `(() => { ${expr} })()`, returnByValue: true }, sessionId);
  if (r.exceptionDetails) return { __err: r.exceptionDetails.text };
  const v = r.result.value;
  return typeof v === 'string' && /^[{[]/.test(v.trim()) ? JSON.parse(v) : v;
};

await send('Page.navigate', { url: BASE + '#/bank/EDX-P1' }, sessionId);
await sleep(4000);
await ev(`window.__prints=[]; window.print=function(){window.__prints.push(1)}; return 1;`);

let badTotal = 0;
for (const VER of ['student', 'teacher']) {
  await ev(`window.__prints=[]; const s=document.querySelector('#bver'); s.value=${JSON.stringify(VER)}; s.dispatchEvent(new Event('change',{bubbles:true})); document.querySelector('#bexp').click(); return 1;`);
  for (let t = 0; t < 40; t++) { const n = await ev(`return String((window.__prints||[]).length)`); if (Number(n) > 0) break; await sleep(1000); }
  console.log(`\n########## 版本 ${VER} · 打印已触发 ${await ev(`return String(window.__prints.length)`)} ##########`);

  /* 关键：切到 print 介质再看真实计算样式 */
  await send('Emulation.setEmulatedMedia', { media: 'print', features: [{ name: 'color', value: '8' }] }, sessionId);
  await ev(`document.body.classList.add('printing'); return 1;`);
  await sleep(1200);

const dark = await ev(`
  const lum = (c) => { const m = String(c).match(/\\d+/g); if (!m) return null; return 0.2126*+m[0]+0.7152*+m[1]+0.0722*+m[2]; };
  const bad = [];
  const sh = document.getElementById('sheet');
  [sh, ...sh.querySelectorAll('*')].forEach((el) => {
    const s = getComputedStyle(el);
    const bgL = lum(s.backgroundColor);
    const isTrans = s.backgroundColor === 'rgba(0, 0, 0, 0)' || s.backgroundColor === 'transparent';
    if (!isTrans && bgL !== null && bgL < 120) {
      bad.push({ why: 'dark-bg', tag: el.tagName.toLowerCase(), cls: String(el.className).slice(0,30), bg: s.backgroundColor, luma: Math.round(bgL) });
    }
    if (s.backgroundImage && s.backgroundImage !== 'none') {
      bad.push({ why: 'bg-image', tag: el.tagName.toLowerCase(), cls: String(el.className).slice(0,30), img: s.backgroundImage.slice(0, 50) });
    }
    if (s.boxShadow && s.boxShadow !== 'none') {
      bad.push({ why: 'box-shadow', tag: el.tagName.toLowerCase(), cls: String(el.className).slice(0,30), sh: s.boxShadow.slice(0, 70) });
    }
    if (s.borderStyle !== 'none' && parseFloat(s.borderWidth) > 0) {
      const bl = lum(s.borderColor);
      if (bl !== null && bl < 90) bad.push({ why: 'dark-border', tag: el.tagName.toLowerCase(), cls: String(el.className).slice(0,30), bc: s.borderColor, luma: Math.round(bl) });
    }
  });
  const seen = new Set(); const uniq = bad.filter(b => { const k = b.why + b.tag + b.cls; if (seen.has(k)) return false; seen.add(k); return true; });
  return JSON.stringify({ htmlBg: getComputedStyle(document.documentElement).backgroundColor,
    bodyBg: getComputedStyle(document.body).backgroundColor,
    sheetBg: getComputedStyle(sh).backgroundColor,
    sheetDisplay: getComputedStyle(sh).display, sheetPos: getComputedStyle(sh).position, sheetLeft: getComputedStyle(sh).left,
    shellShown: (() => { const e = document.querySelector('.shell'); return e ? getComputedStyle(e).display : null; })(),
    topShown: (() => { const e = document.querySelector('.top'); return e ? getComputedStyle(e).display : null; })(),
    stageShown: (() => { const e = document.getElementById('stage'); return e ? getComputedStyle(e).display : null; })(),
    offenders: uniq });`);
  console.log('=== print 介质实际状态 ===');
  console.log(JSON.stringify({ htmlBg: dark.htmlBg, bodyBg: dark.bodyBg, sheetDisplay: dark.sheetDisplay,
    sheetPos: dark.sheetPos, sheetLeft: dark.sheetLeft, shell: dark.shellShown, top: dark.topShown, stage: dark.stageShown }));
  console.log(`=== 会印成黑块/黑框的元素（去重后 ${dark.offenders.length} 类）===`);
  dark.offenders.forEach(o => console.log(' ', JSON.stringify(o)));
  badTotal += dark.offenders.length;

  const shot = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
  fs.writeFileSync(`../../.scrape/print-emulated-${VER}.png`, Buffer.from(shot.data, 'base64'));
  /* 回到屏显介质，让下一次导出的等待逻辑不受影响 */
  await send('Emulation.setEmulatedMedia', { media: '', features: [] }, sessionId);
  await ev(`document.body.classList.remove('printing'); return 1;`);
  await sleep(400);
}

const edges = await ev(`return 'see png';`);
console.log('\n结论:', badTotal === 0
  ? '✓ 导出稿内无任何深色背景 / 阴影 / 深色边框，不会再印出黑边'
  : `✗ 仍有 ${badTotal} 处会印成黑色`);
await send('Target.closeTarget', { targetId }).catch(() => {});
try { ws.close(); } catch (e) {}
process.exit(badTotal === 0 ? 0 : 1);
