// 玻璃拟态验收：用 CDP 驱动无头 Chrome，读取真实计算样式与布局数据。
// 用法: node scripts/qa-glass.mjs [baseUrl]
// 退出码 0 = 全部通过; 1 = 有 fail 项。
import { setTimeout as sleep } from 'node:timers/promises';

const BASE = process.argv[2] || 'http://localhost:4321';
const CDP = 'http://127.0.0.1:9333';
const PAGES = ['/', '/about/', '/cv/', '/blog/', '/projects/', '/project/xingtu-library/', '/exams/', '/contact/', '/404.html'];
const WIDTHS = [
  { name: 'desktop', w: 1440, h: 900 },
  { name: 'mobile', w: 430, h: 932 },
];

const results = [];
let ws;
let idc = 0;
const pending = new Map();

function send(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++idc;
    pending.set(id, { resolve, reject });
    const msg = { id, method, params };
    if (sessionId) msg.sessionId = sessionId;
    ws.send(JSON.stringify(msg));
  });
}

const events = [];
function onMessage(evt) {
  const msg = JSON.parse(evt.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  } else if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
    events.push('console.' + msg.params.type + ': ' + (msg.params.args[0]?.value ?? msg.params.args[0]?.description));
  } else if (msg.method === 'Runtime.exceptionThrown') {
    events.push('exception: ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
  }
}

async function evalIn(sessionId, expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'eval error');
  return r.result.value;
}

const probe = `(() => {
  const cs = (el) => getComputedStyle(el);
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && cs(el).visibility !== 'hidden' && cs(el).display !== 'none'; };
  const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  const glass = [...document.querySelectorAll('.glass')];
  const heavy = glass.filter((el) => !el.classList.contains('glass--soft'));
  const soft = glass.filter((el) => el.classList.contains('glass--soft'));
  const nav = document.querySelector('.nav');
  // 「全页只允许一个」指的是实心香槟金 CTA；导航里的同色系 ghost 不计入
  const cta = [...document.querySelectorAll('a,button')].filter((el) => visible(el) && cs(el).backgroundColor === 'rgb(228, 184, 99)');
  const champText = [...document.querySelectorAll('*')].filter((el) => cs(el).color === 'rgb(228, 184, 99)' && el.children.length === 0).map((el) => el.tagName + '.' + (el.className || '').toString().slice(0, 24));
  const inView = (el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 && r.width > 0; };
  const parsePx = (v) => parseFloat(v) || 0;
  const blurOf = (s) => parsePx(((s.backdropFilter || s.webkitBackdropFilter || '').match(/blur\\(([^)]+)\\)/) || [])[1]);
  // 标准玻璃必须 >=40px（窄屏降级到 28px），轻量层 24px
  const badHeavy = heavy.filter((el) => {
    const s = cs(el); const bf = s.backdropFilter || s.webkitBackdropFilter || 'none';
    return !(blurOf(s) >= 28 && /saturate\\(/.test(bf) && s.boxShadow.split(/,(?![^(]*\\))/).filter(Boolean).length >= 3
             && parsePx(s.borderTopWidth) === 1 && parsePx(s.borderTopLeftRadius) >= 16);
  }).map((el) => (el.className || '').slice(0, 40) + ' → ' + (cs(el).backdropFilter || cs(el).webkitBackdropFilter));
  const badSoft = soft.filter((el) => {
    const s = cs(el);
    return !(blurOf(s) >= 24 && parsePx(s.borderTopLeftRadius) >= 16 && s.boxShadow.split(/,(?![^(]*\\))/).filter(Boolean).length >= 3);
  }).map((el) => (el.className || '').slice(0, 40));
  const fillPct = glass.map((el) => {
    const m = (cs(el).backgroundColor || '').match(/rgba?\\(([^)]+)\\)/);
    return m ? parseFloat((m[1].split(',')[3] ?? '1').trim()) * 100 : 100;
  });
  const maxFill = fillPct.length ? Math.max(...fillPct) : 0;
  const champEls = [...document.querySelectorAll('button,a,.stat__value,h1 span')].filter((el) => {
    const s = cs(el);
    return s.backgroundColor === 'rgb(228, 184, 99)' || s.color === 'rgb(228, 184, 99)';
  }).map((el) => (el.tagName + '.' + el.className).slice(0, 40));
  const imgs = [...document.querySelectorAll('img')].map((im) => ({ src: im.getAttribute('src'), ok: im.complete && im.naturalWidth > 0 }));
  const firstHeavyBlur = heavy[0] ? (cs(heavy[0]).backdropFilter || cs(heavy[0]).webkitBackdropFilter) : 'none';
  const durations = new Set(glass.concat(cta).flatMap((el) => cs(el).transitionDuration.split(',').map((x) => x.trim())));
  const offSpecDurations = [...durations].filter((d) => d !== '0.5s' && d !== '0s');
  return {
    overflow, glassCount: glass.length, heavyInFirstScreen: heavy.filter(inView).length,
    navH: nav ? Math.round(nav.getBoundingClientRect().height) : 0,
    navBlur: nav ? (cs(nav).backdropFilter || cs(nav).webkitBackdropFilter) : 'none',
    ctaCount: cta.length, badHeavy, badSoft, maxFill, champEls, champText, imgs,
    bodyBg: cs(document.body).backgroundColor,
    orbs: document.querySelectorAll('.night-stage__orb').length,
    firstHeavyBlur, offSpecDurations,
    radius: heavy[0] ? cs(heavy[0]).borderTopLeftRadius : (soft[0] ? cs(soft[0]).borderTopLeftRadius : ''),
    focusable: document.querySelectorAll('a[href],button,input,select,textarea').length,
    skip: !!document.querySelector('a[href="#main"]'),
    h1: document.querySelectorAll('h1').length,
    examRows: document.querySelectorAll('#exam-table tbody tr').length,
    chips: document.querySelectorAll('#level-chips .pill, #board-tabs .pill').length,
    labels: document.querySelectorAll('label').length,
    unlabeledInputs: [...document.querySelectorAll('input,select,textarea')].filter((el) => {
      const named = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title');
      if (named) return false;
      if (el.id && document.querySelector('label[for="' + CSS.escape(el.id) + '"]')) return false;
      if (el.closest('label')) return false;
      return true;
    }).length,
    fontFamily: cs(document.body).fontFamily.slice(0, 30),
    interLoaded: document.fonts ? document.fonts.check('600 40px Inter') : false,
  };
})()`;

async function run() {
  const created = await fetch(`${CDP}/json/new?about%3Ablank`, { method: 'PUT' }).then((r) => r.json());
  ws = new WebSocket(created.webSocketDebuggerUrl);
  ws.addEventListener('message', onMessage);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');

  for (const path of PAGES) {
    for (const vp of WIDTHS) {
      await send('Emulation.setDeviceMetricsOverride', {
        width: vp.w, height: vp.h, deviceScaleFactor: 1, mobile: vp.name === 'mobile',
      });
      await send('Page.navigate', { url: BASE + path });
      await sleep(path === '/exams/' ? 2200 : 1200);
      const d = await evalIn(null, probe);
      const fails = [];
      if (d.overflow > 1) fails.push(`横向溢出 ${d.overflow}px`);
      if (d.badHeavy.length) fails.push(`${d.badHeavy.length} 个标准玻璃面板光学不达标: ${d.badHeavy.join('; ')}`);
      if (d.badSoft.length) fails.push(`${d.badSoft.length} 个轻量玻璃层不达标: ${d.badSoft.join('; ')}`);
      if (d.heavyInFirstScreen > 3) fails.push(`首屏满玻璃面板 ${d.heavyInFirstScreen} 个 (>3)`);
      if (d.maxFill > 15) fails.push(`玻璃填充 ${d.maxFill.toFixed(1)}% 白 (>15%)`);
      if (d.ctaCount > 1) fails.push(`可见香槟 CTA ${d.ctaCount} 个 (>1)`);
      if (d.orbs < 3) fails.push('背景光斑不足 3 个');
      if (d.glassCount > 0 && !/blur\((40|28)px\)/.test(d.firstHeavyBlur || '')) fails.push(`首个标准面板模糊 ${d.firstHeavyBlur}`);
      if (d.offSpecDurations.length) fails.push(`过渡时长异常 ${d.offSpecDurations.join(',')}`);
      if (!d.navBlur || d.navBlur === 'none') fails.push('导航无模糊');
      if (d.h1 !== 1) fails.push(`h1 数量 ${d.h1}`);
      if (d.unlabeledInputs > 0) fails.push(`${d.unlabeledInputs} 个表单控件无 label/aria-label`);
      if (path === '/exams/' && vp.name === 'desktop' && d.examRows === 0) fails.push('考试表格未渲染');
      if (path === '/exams/' && d.chips === 0) fails.push('考局/等级筛选未渲染');
      if (d.imgs.some((i) => !i.ok)) fails.push('图片未加载: ' + d.imgs.filter((i) => !i.ok).map((i) => i.src).join(','));

      // 真实键盘 Tab：验证焦点环可见（:focus-visible 只由键盘触发）
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      const ring = await evalIn(null, `(() => {
        const a = document.activeElement;
        if (!a || a === document.body) return { focused: false };
        const s = getComputedStyle(a);
        return { focused: true, tag: a.tagName, cls: (a.className || '').toString().slice(0, 30),
                 focusVisible: a.matches(':focus-visible'), outline: s.outlineStyle + ' ' + s.outlineWidth + ' ' + s.outlineColor };
      })()`);
      if (ring.focused && !ring.focusVisible) fails.push(`键盘焦点不可见: ${ring.tag} ${ring.outline}`);
      d.focusRing = ring;

      results.push({
        path, viewport: vp.name, pass: fails.length === 0, fails,
        metrics: {
          glass: d.glassCount, heavyFirstScreen: d.heavyInFirstScreen, visibleCta: d.ctaCount,
          navHeight: d.navH, radius: d.radius, blur: d.firstHeavyBlur, maxFillPct: +d.maxFill.toFixed(1),
          bodyBg: d.bodyBg, inter: d.interLoaded, font: d.fontFamily,
          examRows: d.examRows, chips: d.chips, focusable: d.focusable, skipLink: d.skip,
          focusRing: ring.outline || 'n/a',
        },
      });
      const tag = fails.length ? 'FAIL' : ' ok ';
      console.log(
        `${tag} ${path.padEnd(12)} ${vp.name.padEnd(8)} glass=${d.glassCount} heavy1st=${d.heavyInFirstScreen} cta=${d.ctaCount} overflow=${d.overflow} fill=${d.maxFill.toFixed(0)}% blur="${(d.firstHeavyBlur || '').replace(/\s+/g, '')}" radius=${d.radius} inter=${d.interLoaded} focus=${ring.focusVisible}` +
          (fails.length ? '\n      · ' + fails.join('\n      · ') : '')
      );
    }
  }

  // 减少动态效果
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Page.navigate', { url: BASE + '/' });
  await sleep(1000);
  const rm = await evalIn(null, `(() => {
    const o = document.querySelector('.night-stage__orb');
    return { anim: getComputedStyle(o).animationName, dur: getComputedStyle(o).animationDuration,
             ctaDur: getComputedStyle(document.querySelector('.btn-cta')).transitionDuration };
  })()`);
  console.log(`\nreduced-motion: orb animation="${rm.anim}" duration=${rm.dur} · cta transition=${rm.ctaDur}`);

  console.log('\nconsole/exceptions:', events.length ? '\n  ' + [...new Set(events)].join('\n  ') : 'none');
  const failed = results.filter((r) => !r.pass);
  console.log(`\n合计 ${results.length} 项检查，通过 ${results.length - failed.length}，失败 ${failed.length}`);
  ws.close();
  process.exit(failed.length ? 1 : 0);
}

run().catch((e) => {
  console.error('QA 运行失败:', e.message);
  process.exit(2);
});
