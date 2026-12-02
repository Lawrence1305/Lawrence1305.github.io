/**
 * 验收导出功能：拦截 window.print，检查生成的 A4 稿内容；再用 CDP printToPDF 产出真实 PDF。
 * 同时复测底部亮度。
 */
const BASE = process.argv[2] || 'http://127.0.0.1:4331/projects/xingtu-library/index.html';
const CDP = process.argv[3] || 'http://127.0.0.1:9231';
const outDir = process.argv[4] || '../../.scrape';   // argv[2]=BASE argv[3]=CDP argv[4]=输出目录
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
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);

const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: `(() => { ${expr} })()`, returnByValue: true }, sessionId);
  if (r.exceptionDetails) return { __err: (r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text };
  const v = r.result.value;
  if (typeof v === 'string' && /^[{[]/.test(v.trim())) { try { return JSON.parse(v); } catch (e) { return v; } }
  return v;
};

// 拦截 print：导航会重建上下文，所以每次 goto 后都要重新注入（见 exportSheet 内）
const nop = () => {};
nop();

async function exportSheet(hash, verSel, btnSel, label) {
  await send('Page.navigate', { url: BASE + hash }, sessionId);
  await sleep(4200);
  /* 导航会重建 JS 上下文：print 拦截必须重新注入，否则统计永远是 0 */
  await ev(`window.__prints = []; window.print = function () { window.__prints.push(document.title); }; return 1;`);
  const hasCtl = await ev(`
    const sel = document.querySelector(${JSON.stringify(verSel)}), btn = document.querySelector(${JSON.stringify(btnSel)});
    return JSON.stringify({ sel: !!sel, btn: !!btn, opts: sel ? [...sel.options].map(o => o.value + ':' + o.textContent.trim().slice(0,14)) : [],
      scheme: getComputedStyle(document.documentElement).colorScheme,
      selBg: sel ? getComputedStyle(sel).backgroundColor : null,
      selColor: sel ? getComputedStyle(sel).color : null,
      optBg: sel && sel.querySelector('option') ? getComputedStyle(sel.querySelector('option')).backgroundColor : null });`);
  console.log(`\n=== ${label} 控件 ===`);
  console.log(' ', JSON.stringify(hasCtl));
  const out = {};
  for (const v of ['student', 'teacher']) {
    await ev(`window.__prints = []; const s = document.querySelector(${JSON.stringify(verSel)}); s.value = ${JSON.stringify(v)}; s.dispatchEvent(new Event('change', {bubbles:true})); document.querySelector(${JSON.stringify(btnSel)}).click(); return 1;`);
    /* 打印前会等题图（最多 30s），这里轮询等它真的被调用，而不是猜一个固定时长 */
    for (let t = 0; t < 46; t++) {
      const n = await ev(`return String((window.__prints || []).length);`);
      if (Number(n) > 0) break;
      await sleep(1000);
    }
    await sleep(500);
    out[v] = await ev(`
      const sh = document.getElementById('sheet');
      if (!sh) return JSON.stringify({ err: 'no #sheet' });
      const txt = sh.innerText || '';
      const msLinks = [...sh.querySelectorAll('a')].filter(a => /评分方案|mark ?scheme|MS_/i.test((a.textContent||'') + ' ' + (a.getAttribute('href')||''))).length;
      return JSON.stringify({
        printed: window.__prints.length, title: window.__prints[0] || null,
        sections: sh.querySelectorAll('.sh-sec').length,
        items: sh.querySelectorAll('.sh-it').length,
        qItems: sh.querySelectorAll('.sh-sec:not(.sh-ans) .sh-it').length,
        ansBlock: !!sh.querySelector('.sh-ans'),
        ansItems: sh.querySelectorAll('.sh-ans .sh-it').length,
        hasSteps: sh.querySelectorAll('.sh-steps').length,
        katex: sh.querySelectorAll('.katex').length,
        imgs: sh.querySelectorAll('img').length,
        imgsLoaded: [...sh.querySelectorAll('img')].filter(i => i.complete && i.naturalWidth > 0).length,
        blanks: sh.querySelectorAll('.sh-blank').length,
        msLinks: msLinks,
        leakAnswer: /分步解法|答案与解析|官方评分点/.test(txt),
        hasFillLine: /姓名|班级/.test(txt),
        textLen: txt.length,
      });`);
    console.log(`\n--- ${label} / ${v} ---`);
    console.log(' ', JSON.stringify(out[v]));
    if (v === 'student' && (out[v].ansBlock || out[v].leakAnswer || out[v].msLinks > 0 || out[v].ansItems > 0)) {
      console.log('  ✗ 学生版存在答案泄漏');
    }
    console.log(`\n--- ${label} / ${v} ---`);
    console.log(' ', JSON.stringify(out[v]));
  }
  return out;
}

const d = await exportSheet('#/drills/EDX-P1/U1', '#dver', '#dexp', '出题器');
const b = await exportSheet('#/bank/EDX-P1', '#bver', '#bexp', '真题库');

/* 用 printToPDF 真出一版，确认 @media print 生效且不是空文件 */
await send('Runtime.evaluate', { expression: `document.body.classList.add('printing'); void 0` }, sessionId);
await sleep(400);
const pdf = await send('Page.printToPDF', { printBackground: false, preferCSSPageSize: true, paperWidth: 8.27, paperHeight: 11.69, marginTop: 0.55, marginBottom: 0.55, marginLeft: 0.6, marginRight: 0.6 }, sessionId);
fs.writeFileSync(outDir + '/export-sample.pdf', Buffer.from(pdf.data, 'base64'));
console.log('\nPDF 样例: export-sample.pdf', fs.statSync(outDir + '/export-sample.pdf').size, 'bytes');
await send('Runtime.evaluate', { expression: `document.body.classList.remove('printing'); void 0` }, sessionId);

/* 底部亮度复测 */
for (const [n, h] of [['bank', '#/bank/EDX-P1'], ['drills', '#/drills/EDX-P1/U1']]) {
  await send('Page.navigate', { url: BASE + h }, sessionId);
  await sleep(3600);
  const s = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
  fs.writeFileSync(outDir + `/after-${n}.png`, Buffer.from(s.data, 'base64'));
}
const sel = await ev(`const s = document.querySelector('select');
  return JSON.stringify({ colorScheme: getComputedStyle(document.documentElement).colorScheme,
    selectBg: s && getComputedStyle(s).backgroundColor, selectColor: s && getComputedStyle(s).color,
    optionBg: s && s.querySelector('option') ? getComputedStyle(s.querySelector('option')).backgroundColor : null,
    optionColor: s && s.querySelector('option') ? getComputedStyle(s.querySelector('option')).color : null,
    innerGlass: (() => { const it = document.querySelector('.page .item'); return it ? getComputedStyle(it).backdropFilter + ' / ' + getComputedStyle(it).backgroundColor : null; })() });`);
console.log('\n=== 修好的下拉框（页面实测）===');
console.log(' ', JSON.stringify(sel));

const cleanStudent = (x) => x && x.printed === 1 && x.ansBlock === false && x.ansItems === 0
  && x.items > 0 && !x.leakAnswer && x.msLinks === 0;
const ok = cleanStudent(d.student) && cleanStudent(b.student)
  && d.teacher && d.teacher.ansBlock && d.teacher.ansItems === d.teacher.qItems
  && b.teacher && b.teacher.ansBlock && b.teacher.ansItems === b.teacher.qItems
  && b.student.imgsLoaded === b.student.imgs;
console.log('\n结论:', ok
  ? '✓ 学生版无答案且不含评分方案入口；教师版答案与题数一一对应；打印稿题图全部就绪'
  : '✗ 有问题，见上方各表');
await send('Target.closeTarget', { targetId }).catch(() => {});
try { ws.close(); } catch (e) {}
process.exit(ok ? 0 : 1);
