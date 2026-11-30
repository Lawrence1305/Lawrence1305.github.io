/**
 * 用 CDP 给资料库取一组真实运行截图，输出到 public/images/projects/<name>/。
 * 前置：chrome --headless=new --remote-debugging-port=9222 --window-size=1440,900 about:blank
 * 用法：node tools/capture-shots.mjs [baseUrl] [cdpUrl] [outDir]
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const BASE = process.argv[2] || 'http://127.0.0.1:4321/projects/xingtu-library/index.html';
const CDP = process.argv[3] || 'http://127.0.0.1:9222';
const REPO = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '../../..');
const OUT = process.argv[4] || path.join(REPO, 'public/images/projects/xingtu-library');
const W = 1440, H = 900;

/** name: 文件名；hash: 路由；wait: 渲染等待；scroll: 截图前滚过的像素 */
const SHOTS = [
  { name: '01-overview', hash: '#/', wait: 2600 },
  { name: '02-subject-units', hash: '#/subject/EDX-P1', wait: 2200 },
  { name: '03-handout', hash: '#/unit/EDX-P1/U8', wait: 3000, scroll: 420 },
  { name: '04-bank-markscheme', hash: '#/bank/CIE-0580', wait: 3000, open: true },
  { name: '05-drill-generator', hash: '#/drills/EDX-P1/U1', wait: 3400 },
  { name: '06-book-reader', hash: '#/book/EDX-P1/U1', wait: 3200 },
  { name: '07-tmua', hash: '#/tmua', wait: 3000, scroll: 260 },
  { name: '08-step-island', hash: '#/step/poly', wait: 3400, scroll: 300 },
  { name: '09-interview', hash: '#/interview/K', wait: 3600 },
  { name: '10-papers', hash: '#/papers', wait: 2400 },
];

let ws, id = 0;
const pending = new Map();
const send = (m, p = {}, sessionId) => new Promise((res, rej) => {
  const mid = ++id; pending.set(mid, { res, rej });
  ws.send(JSON.stringify({ id: mid, method: m, params: p, ...(sessionId ? { sessionId } : {}) }));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

ws = new WebSocket((await (await fetch(CDP + '/json/version')).json()).webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
ws.onmessage = (e) => {
  const d = JSON.parse(e.data);
  if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); }
  else if (d.method && d.method.startsWith('Page.')) { /* 忽略 */ }
};

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
await send('Page.enable', {}, sessionId);
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: false }, sessionId);

fs.mkdirSync(OUT, { recursive: true });
for (const s of SHOTS) {
  await send('Page.navigate', { url: BASE + s.hash }, sessionId);
  await sleep(s.wait);
  if (s.open) {
    // 展开若干「评分点 / 答案」折叠块，让截图里有答案内容
    await send('Runtime.evaluate', {
      expression: `(() => { const v = document.getElementById('view');
        const d = [...v.querySelectorAll('details.ans')].slice(0, 3); d.forEach(x => x.open = true);
        return d.length; })()`,
    }, sessionId);
    await sleep(1400);
  }
  if (s.scroll) { await send('Runtime.evaluate', { expression: `window.scrollTo(0, ${s.scroll})` }, sessionId); await sleep(700); }
  const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
  fs.writeFileSync(path.join(OUT, s.name + '.png'), Buffer.from(data, 'base64'));
  console.log('✓', s.name);
}
await send('Target.closeTarget', { targetId }).catch(() => {});
try { ws.close(); } catch (e) {}
const files = fs.readdirSync(OUT).filter((f) => f.endsWith('.png'));
const t = files.reduce((a, f) => a + fs.statSync(path.join(OUT, f)).size, 0);
console.log(`输出 ${files.length} 张到 ${OUT}（${(t / 1048576).toFixed(1)} MB）`);
// CDP 的 WebSocket 会让事件循环一直存活，显式退出
process.exit(0);
