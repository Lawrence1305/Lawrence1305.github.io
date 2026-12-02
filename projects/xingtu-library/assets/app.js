/* ============================================================================
   星图资料库 · 单页应用
   数据层由 tools/build.mjs 生成到 data/（script 可加载的 JS，file:// 也能读）
   ========================================================================== */
(() => {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const app = $('#view');

  /* ------------------------------------------------------------ 资源加载 */
  /** 构建版本戳，由 tools/version-assets.mjs 在每次构建后注入（勿手改这一行） */
  const BUILD = "f4787b01d6";
  const cacheBust = (src) => (BUILD && src.startsWith('data/') && !src.includes('?') ? src + '?v=' + BUILD : src);
  const cache = {};
  function loadScript(src) {
    const key = cacheBust(src);
    if (cache[key]) return cache[key];
    cache[key] = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = key;
      s.onload = () => res(true);
      s.onerror = () => { delete cache[key]; rej(new Error('load fail: ' + src)); };
      document.head.appendChild(s);
    });
    return cache[key];
  }
  async function data(key) {
    await loadScript('data/' + key + '.js');
    const v = (window.XTL || {})[key];
    if (v === undefined) throw new Error('missing data: ' + key);
    return v;
  }
  const manifest = () => data('manifest');

  /* ------------------------------------------------------------ 小工具 */
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  /* ------------------------------------------------------------ 本地镜像 / 源站直链
   * 部署版不含 q/ 与 books/，重资源走源站直链（assets.aleveltoolbox.com 匿名可访问）；
   * 离线镜像版含这些目录，构建时会写出 data/mirror.js 作为哨兵。同一份数据两边通用。
   */
  const TOWER = 'https://aleveltoolbox.com/xingtu-tower/';
  const STATIC_LOCAL = { 'static/fig/': 'q/tmua/fig/', 'static/figs/': 'q/interview/figs/', 'static/sketch/': 'q/interview/sketch/' };
  const STATIC_REMOTE = {
    'static/fig/': TOWER + 'tmua/static/fig/',
    'static/figs/': TOWER + 'interview/static/figs/',
    'static/sketch/': TOWER + 'interview/static/sketch/',
  };
  let MIRROR = false;
  async function probeMirror() {
    try { await loadScript('data/mirror.js'); MIRROR = window.XTL_MIRROR === 1; } catch (e) { MIRROR = false; }
    return MIRROR;
  }
  /** 单个资源引用 → 实际可加载的 URL（镜像在则用本地，否则用直链） */
  function refSrc(u) {
    if (!u || typeof u !== 'string') return u;
    if (/^https?:/.test(u)) {
      if (!MIRROR) return u;
      const i = u.indexOf('/xingtu/');
      return i < 0 ? u : u.slice(i + '/xingtu/'.length);
    }
    for (const k in STATIC_LOCAL) {
      if (u.startsWith(k)) return (MIRROR ? STATIC_LOCAL[k] : STATIC_REMOTE[k]) + u.slice(k.length);
    }
    return u;
  }
  /** 正文 HTML 里内嵌的相对引用同样按镜像状态改写 */
  function refHtml(s) {
    let o = String(s == null ? '' : s);
    for (const k in STATIC_LOCAL) o = o.split(k).join(MIRROR ? STATIC_LOCAL[k] : STATIC_REMOTE[k]);
    if (!MIRROR) o = o.replace(/(src|href)="(?!https?:|data:|\.|\/|#)([^"]+\.(?:png|jpe?g|webp|svg|gif))"/g, '$1="' + TOWER + 'interview/$2"');
    return o;
  }
  /** 内容里的 HTML（表格/列表/公式）来自源站讲义，按原样注入后再交给 KaTeX */
  const raw = (s) => refHtml(s);
  const num = (n) => (n || 0).toLocaleString('en-US');
  const uniq = (a) => Array.from(new Set(a.filter(Boolean)));
  const sum = (xs) => xs.reduce((a, x) => a + (x || 0), 0);
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  function math(root) {
    if (!window.katex || !window.renderMathInElement) return;
    window.renderMathInElement(root, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '\\[', right: '\\]', display: true },
        { left: '$', right: '$', display: false },
        { left: '\\(', right: '\\)', display: false },
      ],
      // 源站讲义里有大量「中文夹在 $ 之间」的写法（$x=3$ 都…），
      // 逐字符的 unicodeTextInMathMode 警告没有处理价值，静音即可。
      strict: (code) => (['unicodeTextInMathMode', 'missingImport', 'unknownSymbol', 'unicodeTextInMathMode'].includes(code) ? 'ignore' : 'warn'),
      throwOnError: false,
      trust: true,
      ignoreTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'],
    });
  }

  /** 镜像在则用站内相对路径，否则还原成源站整链 */
  function remoteOf(f) {
    if (typeof f !== 'string' || !f) return null;
    if (/^https?:/.test(f)) return f;
    for (const k in STATIC_REMOTE) if (f.startsWith(k)) return STATIC_REMOTE[k] + f.slice(k.length);
    return TOWER + f;
  }
  function figUrl(f) { return refSrc(f); }

  /** 题图 / 示意图区块（镜像在则本地，否则直链）；点击可原图打开 */
  function imgGroup(list, cls) {
    const xs = (list || []).filter(Boolean);
    if (!xs.length) return '';
    return `<div class="figs${cls ? ' ' + cls : ''}">${xs.map((f) => {
      const src = figUrl(f);
      const back = remoteOf(f);
      const onerr = back && back !== src ? ` onerror="this.onerror=null;this.src='${esc(back)}'"` : '';
      return `<a class="fig" href="${esc(back || src)}" target="_blank" rel="noopener" title="点击查看原图">` +
        `<img loading="lazy" src="${esc(src)}" alt="题目配图"${onerr}></a>`;
    }).join('')}</div>`;
  }
  function figsBlock(list) { return imgGroup(list); }

  /**
   * qp / ms / figs 这些数组里装的是「截图 URL」而不是文本
   * （qp=题面扫描，ms=评分方案扫描，共 2.2 万+ 张）。
   * 早先按文本输出，页面上就只剩一串裸链接；这里按内容分流。
   */
  const IMGREF = /^(?:https?:\/\/\S+|static\/\S+|q\/\S+)\.(?:png|jpe?g|webp|gif|svg)$/i;
  const isImgRef = (x) => typeof x === 'string' && !/[<>"']/.test(x) && IMGREF.test(x.trim());
  function mediaSplit(list) {
    const imgs = [], texts = [];
    for (const it of list || []) {
      if (it == null || it === '') continue;
      if (typeof it === 'string') { isImgRef(it) ? imgs.push(it.trim()) : texts.push(it); }
      else if (typeof it === 'object') {
        if (it.img && isImgRef(it.img)) imgs.push(it.img);
        if (it.t) texts.push(it.t);
        else if (it.text) texts.push(it.text);
      }
    }
    return { imgs, texts };
  }

  /* ------------------------------------------------------------ 导航 */
  const SECTIONS = [
    { key: 'overview', href: '#/', label: '总览' },
    { key: 'subjects', href: '#/subjects', label: '科目 · 讲义 · 题库' },
    { key: 'books', href: '#/books', label: '电子宝典' },
    { key: 'tmua', href: '#/tmua', label: 'TMUA' },
    { key: 'step', href: '#/step', label: 'STEP' },
    { key: 'interview', href: '#/interview', label: '牛剑面试' },
    { key: 'papers', href: '#/papers', label: '真题卷目录' },
    { key: 'docs', href: '#/docs', label: '平台资料' },
    { key: 'about', href: '#/about', label: '复刻说明' },
  ];
  let NAVEXTRA = '';

  function renderNav(active) {
    $('#nav').innerHTML =
      '<div class="nav-h">资料板块</div>' +
      SECTIONS.map((s) => `<a class="nav-i ${s.key === active ? 'on' : ''}" href="${s.href}">${s.label}</a>`).join('') +
      NAVEXTRA;
  }

  /* ------------------------------------------------------------ 渲染骨架 */
  function page(title, sub, body, active) {
    renderNav(active);
    app.innerHTML = `<section class="glass page">
      <h1 class="pg">${title}</h1>
      ${sub ? `<div class="sub">${sub}</div>` : ''}
      ${body}
    </section>`;
    math(app);
  }
  const loading = () => { renderNav(''); app.innerHTML = '<div class="glass page loading">载入中…</div>'; };
  const failbox = (e) => { app.innerHTML = `<div class="glass page"><h1 class="pg">载入失败</h1><div class="sub"><code>${esc(e && e.message)}</code></div></div>`; };
  /**
   * 仓库副本不含复刻数据：data/ 由 tools/build.mjs 从本地抓取缓存生成，不入库。
   * 纯代码部署（如 GitHub Pages）读不到清单时，给出明确说明而不是技术报错。
   */
  function noData() {
    renderNav('');
    app.innerHTML = `<section class="glass page">
      <h1 class="pg">星图资料库 · 此副本未包含数据</h1>
      <div class="sub">你访问的是仓库里的应用代码副本。复刻内容（讲义、题库、答案、宝典）
        由 <code>tools/build.mjs</code> 从本地抓取缓存生成，不进入 Git，因此这份副本没有数据层。</div>
      <h2>怎么看完整内容</h2>
      <table class="list"><tbody>
        <tr><td>线上完整版</td><td><a href="https://ylawrence.top/projects/xingtu-library/">ylawrence.top/projects/xingtu-library/</a></td></tr>
        <tr><td>本地构建</td><td>先跑 <code>.scrape/xt/</code> 下的抓取脚本，再 <code>node tools/build.mjs</code>，然后直接打开 <code>index.html</code></td></tr>
        <tr><td>离线全量备份</td><td><code>node tools/make-offline.mjs</code>（含题图、宝典页与 PDF）</td></tr>
      </tbody></table>
      <h2>这份副本里仍然可用的部分</h2>
      <p class="note">界面、路由、样式、出题器运行逻辑与 <code>tools/</code> 下的构建与验收脚本都在仓库里；
      题库与讲义的文本全部在生成的 <code>data/</code> 目录中。</p>
    </section>`;
  }

  /* ============================================================ 总览 */
  async function vOverview() {
    loading();
    const M = await manifest(); const s = M.stats;
    const byBoard = {};
    M.books.forEach((b) => { (byBoard[b.board] = byBoard[b.board] || []).push(b); });
    page('星图资料库', `IGCSE / A-Level 数学 · 讲义 · 真题库 · 评分点答案 · 电子宝典 · 入学考试的完整复刻（不含排课与教务）`, `
      <div class="tiles">
        <div class="stat glass champ"><b>${num(s.bankQuestions)}</b><span>真题（题库）</span></div>
        <div class="stat glass"><b>${num(s.bankMarked)}</b><span>带评分点答案</span></div>
        <div class="stat glass"><b>${num(s.units)}</b><span>单元讲义</span></div>
        <div class="stat glass"><b>${num(s.handoutSections)}</b><span>讲义小节</span></div>
        <div class="stat glass"><b>${num(s.challengeQuestions)}</b><span>挑战题</span></div>
        <div class="stat glass"><b>${num(s.bookSets)}</b><span>电子宝典</span></div>
        <div class="stat glass"><b>${num(s.pastPapers)}</b><span>真题卷</span></div>
        <div class="stat glass"><b>${num(s.interviewItems)}</b><span>面试题</span></div>
      </div>
      <h2>科目</h2>
      ${Object.entries(byBoard).map(([boardName, list]) => `
        <h3>${esc(boardName)} · ${list.length} 科</h3>
        <div class="grid c3">${list.map((b) => subjectCard(b)).join('')}</div>`).join('')}
      <h2>专项</h2>
      <div class="grid c2">
        ${miniCard('#/tmua', 'TMUA', `${num(s.tmuaItems)} 道专项题（含答案与逐选项错因）· ${num(s.tmuaMocks)} 套限时模考 · 12 个方法星系`)}
        ${miniCard('#/step', 'STEP 2 & 3', `${num(s.stepIslands)} 个专题星岛 · ${num(s.stepTechniques)} 条方法 · 五层递进`)}
        ${miniCard('#/interview', '牛剑数学面试', `${num(s.interviewGalaxies)} 大星系 · ${num(s.interviewItems)} 道思维题（证明与解析）`)}
        ${miniCard('#/books', '电子宝典', `${num(s.bookSets)} 套 · ${num(s.bookUnitPages)} 个单元页（离线可读）· ${num(s.bookPdfLinks)} 个 PDF 直链`)}
        ${miniCard('#/papers', '真题卷目录', `${num(s.pastPapers)} 张试卷 · ${num(s.paperPdfs)} 个 QP/MS 直链，按考局与年份整理`)}
        ${miniCard('#/docs', '平台资料', '官方全景介绍、27 科双语大纲、机器可读知识库（llms / ai-facts）')}
      </div>
      <div class="note">共 ${num(s.bankQuestions + s.challengeQuestions + s.tmuaItems + s.interviewItems + s.handoutDrills + s.stepExamples)} 道题 / 练习 / 生成项，${num(s.figures)} 张题图已本地镜像。</div>
    `, 'overview');
  }

  const miniCard = (href, t, d) => `<a class="glass card" href="${href}"><h4>${esc(t)}</h4><div class="en">${esc(d)}</div></a>`;
  const subjectCard = (b) => `<a class="glass card" href="#/subject/${b.id}">
      <h4>${esc(b.label)}</h4><div class="en">${esc(b.subtitle || '')}</div>
      <div class="meta">
        <span class="pill">${b.unitCount} 单元</span>
        <span class="pill acc">${num(b.bankQuestions)} 真题</span>
        <span class="pill">${num(b.challengeCount)} 挑战</span>
        ${b.drillUnits ? `<span class="pill ok">${b.drillUnits} 出题器</span>` : ''}
      </div></a>`;

  /* ============================================================ 科目列表 */
  async function vSubjects() {
    loading();
    const M = await manifest();
    const groups = {};
    M.books.forEach((b) => { const k = b.board + ' · ' + b.group; (groups[k] = groups[k] || []).push(b); });
    NAVEXTRA = '<div class="nav-h">快速跳转</div>' + M.books.map((b) =>
      `<a class="nav-i" href="#/subject/${b.id}">${esc(b.id)}<i>${num(b.bankQuestions)}</i></a>`).join('');
    page('科目 · 讲义 · 题库', `${M.books.length} 科：每科含单元讲义、真题库（含官方评分点）、挑战题与基础训练出题器`,
      Object.entries(groups).map(([g, list]) => `<h3>${esc(g)}</h3>
        <div class="grid c3">${list.map(subjectCard).join('')}</div>`).join(''), 'subjects');
  }

  /* ============================================================ 单科 */
  async function vSubject(bid) {
    loading();
    const M = await manifest();
    const b = M.books.find((x) => x.id === bid);
    if (!b) return vSubjects();
    const units = b.units.map((u) => {
      const h = b.handouts.find((x) => x.id === u.id) || {};
      return `<tr>
        <td><b>${esc(u.id)}</b> · ${esc(u.no || '')}</td>
        <td><a href="#/unit/${bid}/${u.id}">${esc(u.zh || '')}</a><div class="note" style="margin:0">${esc(u.en || '')}</div></td>
        <td>${(u.topics || []).map((t) => `<span class="pill">${esc(t)}</span>`).join(' ') || '—'}</td>
        <td>${num(u.n || h.n || 0)}</td>
        <td>${h.sections ? num(h.sections) + ' 节' : '—'}</td>
        <td>${h.drills ? num(h.drills) + ' 练' : '—'}</td>
        <td><a href="#/unit/${bid}/${u.id}">讲义</a>${b.bankQuestions ? ` · <a href="#/bank/${bid}/${u.id}">题库</a>` : ''}
            ${b.challengeCount ? ` · <a href="#/challenge/${bid}/${u.id}">挑战</a>` : ''}
            ${b.drillUnits ? ` · <a href="#/drills/${bid}/${u.id}">出题</a>` : ''}</td>
      </tr>`;
    }).join('');
    NAVEXTRA = '<div class="nav-h">' + esc(bid) + '</div>' +
      `<a class="nav-i" href="#/unit-view/${bid}">讲义总览</a>` +
      (b.bankQuestions ? `<a class="nav-i" href="#/bank/${bid}">真题库<i>${num(b.bankQuestions)}</i></a>` : '') +
      (b.challengeCount ? `<a class="nav-i" href="#/challenge/${bid}">挑战题<i>${num(b.challengeCount)}</i></a>` : '') +
      (b.drillUnits ? `<a class="nav-i" href="#/drills/${bid}">基础训练出题器</a>` : '') +
      `<a class="nav-i" href="#/papers/${bid}">真题卷<i>${num(b.bankSessions)}</i></a>`;
    page(b.label, `${esc(b.subtitle || '')} · ${b.board} · ${b.group}
      <div class="meta" style="margin-top:10px">
        <span class="pill">${b.unitCount} 单元</span><span class="pill acc">${num(b.questions)} 题（目录口径）</span>
        <span class="pill">${num(b.bankQuestions)} 题在库</span><span class="pill ok">${num(b.bankMarked)} 带评分点</span>
        <span class="pill">${num(b.challengeCount)} 挑战题</span><span class="pill">${num(b.bankSessions)} 张卷</span>
      </div>`,
      `<div class="bar">
        <a class="chip" href="#/bank/${bid}">打开真题库</a>
        <a class="chip" href="#/challenge/${bid}">打开挑战题</a>
        <a class="chip" href="#/drills/${bid}">基础训练出题器</a>
        <a class="chip" href="#/unit/${bid}/${(b.units[0] || {}).id || 'U1'}">从第一单元讲义开始</a>
      </div>
      <table class="list"><thead><tr><th>单元</th><th>名称</th><th>考点</th><th>题量</th><th>讲义</th><th>练习</th><th>入口</th></tr></thead>
      <tbody>${units}</tbody></table>`, 'subjects');
  }

  /* ============================================================ 单元讲义 */
  async function vUnit(bid, uid) {
    loading();
    const M = await manifest();
    const b = M.books.find((x) => x.id === bid);
    if (!b) return vSubjects();
    const doc = await data(`handouts/${bid}/${uid}`).catch(() => null);
    const u = b.units.find((x) => x.id === uid) || {};
    const idx = b.units.findIndex((x) => x.id === uid);
    const prev = b.units[idx - 1], next = b.units[idx + 1];
    if (!doc) {
      return page(`${bid} ${uid} · ${esc(u.zh || '')}`, '该单元没有抓到讲义文件',
        `<div class="empty">可先看<a href="#/bank/${bid}">真题库</a>或<a href="#/subject/${bid}">返回科目</a></div>`, 'subjects');
    }
    const districts = (doc.districts || []).map((d) => `
      <div class="glass district">
        <div class="dh"><span class="pill">${esc(d.code || d.id)}</span><b>${esc(d.zh || d.id)}</b>
          ${d.hue != null ? `<span class="pill">色相 ${d.hue}</span>` : ''}</div>
        ${(d.methods || []).map((m) => `
          <div class="method">
            <h4 style="margin:14px 0 4px;font-size:15px">${esc(m.zh || m.id)}
              <span class="pill" style="margin-left:6px">${esc(m.id)}</span>
              ${m.kind ? `<span class="pill">${esc(m.kind)}</span>` : ''}
              ${m.bookSec ? `<span class="pill">宝典 ${esc(m.bookSec)}</span>` : ''}</h4>
            ${(m.sections || []).map((s) => `
              <div class="sec">
                <div class="sh">${esc(s.h || '')}</div>
                ${s.lead ? `<p class="note" style="color:var(--muted);margin:0 0 8px">${raw(s.lead)}</p>` : ''}
                ${s.show ? `<div class="prose">${raw(s.show)}</div>` : ''}
                ${(s.items || []).length ? `<ul>${s.items.map((i) => `<li class="prose">${raw(i)}</li>`).join('')}</ul>` : ''}
              </div>`).join('')}
            ${m.drill && ((m.drill.items || []).length || (m.drill.words || []).length) ? drillBlock(m.drill) : ''}
          </div>`).join('')}
      </div>`).join('');

    NAVEXTRA = '<div class="nav-h">' + esc(bid) + ' 单元</div>' +
      b.units.map((x) => `<a class="nav-i ${x.id === uid ? 'on' : ''}" href="#/unit/${bid}/${x.id}">${esc(x.id)} ${esc(x.zh || '')}</a>`).join('');

    page(`${esc(bid)} ${esc(uid)} · ${esc(u.zh || '')}`,
      `${esc(u.en || '')} · 共 ${(u.n || 0)} 道真题 · ${(doc.districts || []).length} 个知识区
       <div class="bar" style="margin:12px 0 0">
         ${prev ? `<a class="chip" href="#/unit/${bid}/${prev.id}">← ${prev.id}</a>` : ''}
         ${next ? `<a class="chip" href="#/unit/${bid}/${next.id}">${next.id} →</a>` : ''}
         ${b.bankQuestions ? `<a class="chip" href="#/bank/${bid}/${uid}">本单元题库</a>` : ''}
         ${b.challengeCount ? `<a class="chip" href="#/challenge/${bid}/${uid}">本单元挑战题</a>` : ''}
         ${b.drillUnits ? `<a class="chip" href="#/drills/${bid}/${uid}">出题器</a>` : ''}
       </div>`,
      `${doc.summary && doc.summary.lead ? `<div class="lead">${raw(doc.summary.lead)}</div>` : ''}
       ${doc.summary && doc.summary.sheet ? `<h2>公式与法则表</h2><div class="glass item prose">${raw(doc.summary.sheet)}</div>` : ''}
       <h2>知识区与方法</h2>${districts}`, 'subjects');
  }

  /** 讲义内嵌 drill：[[答案]] 语法 */
  function drillBlock(d) {
    const words = (d.words || []).length ? `<h4 style="font-size:14px;margin:16px 0 6px">术语对照</h4>
      <div class="words">${d.words.map((w) => `<div><em>${raw(w[0])}</em><span>${raw(w[1])}</span></div>`).join('')}</div>` : '';
    const items = (d.items || []).map((it, n) => {
      const body = raw(it.fill || it.q || '').replace(/\[\[([\s\S]*?)\]\]/g,
        (m, a) => `<span class="blank">答案 <b>${a}</b></span>`);
      return `<div class="sec"><div class="sh">${n + 1}. ${raw(it.q || '')}</div><div class="prose">${body}</div></div>`;
    }).join('');
    return `<details class="ans"><summary>基础训练 · 词表与填空（${(d.items || []).length} 题）</summary>
      <div class="in">${d.intro ? `<p class="note">${esc(d.intro)}</p>` : ''}${words}${items}</div></details>`;
  }

  /* ============================================================ 真题库 */
  const bankState = { bid: null, unit: '', tier: '', year: '', q: '', limit: 60 };
  /** 出题器最近一次生成的卷子，导出 PDF 时复用同一批题目 */
  let LAST_DRILL = { bid: '', unit: '', n: 0, tier: '', sections: [] };

  async function vBank(bid, unit) {
    loading();
    if (!bid) {
      const M = await manifest();
      return vSubjects();
    }
    const d = await data('books/' + bid + '.bank').catch(() => null);
    const M = await manifest();
    const b = M.books.find((x) => x.id === bid);
    if (!d) return page(bid, '该科目没有抓到题库', `<div class="empty">见科目页</div>`, 'subjects');
    /* 切换科目时重置筛选：否则上一科的搜索词会残留，新科目看起来「没有题目」 */
    if (bankState.bid !== bid) Object.assign(bankState, { bid, unit: '', tier: '', year: '', q: '', limit: 60 });
    else if (unit) bankState.unit = unit;
    else if (location.hash === '#/bank/' + bid) bankState.unit = '';
    if (bankState.q === undefined) bankState.q = '';

    const years = uniq(d.questions.map((q) => String(q.year))).sort().reverse();
    const tiers = uniq(d.questions.map((q) => q.tier));
    const units = uniq(d.questions.flatMap((q) => q.units || (q.unit ? [q.unit] : []))).sort();

    const filtered = d.questions.filter((q) =>
      (!bankState.unit || (q.units || []).indexOf(bankState.unit) >= 0 || q.unit === bankState.unit) &&
      (!bankState.tier || q.tier === bankState.tier) &&
      (!bankState.year || String(q.year) === bankState.year) &&
      (!bankState.q || matchQ(q, bankState.q)));

    NAVEXTRA = '<div class="nav-h">' + esc(bid) + '</div>' +
      `<a class="nav-i ${bankState.unit ? '' : 'on'}" href="#/bank/${bid}">全部真题<i>${num(d.questions.length)}</i></a>` +
      units.map((u) => `<a class="nav-i ${bankState.unit === u ? 'on' : ''}" href="#/bank/${bid}/${u}">${esc(u)}<i>${num(d.questions.filter((q) => (q.units || []).indexOf(u) >= 0).length)}</i></a>`).join('');

    page(`${esc(bid)} · 真题库`,
      `${esc(b.label)} · ${num(d.totalQuestions)} 题 · ${num(d.totalSessions)} 张卷 · 每题带官方评分点（M/A/B 分数码）`,
      `<div class="bar">
        <div class="searchbox"><input id="bq" type="search" placeholder="题干 / 标签 / 编号 关键词" aria-label="题库筛选" value="${esc(bankState.q)}"></div>
        <select class="chip" id="bunit" aria-label="单元"><option value="">全部单元</option>${units.map((u) => `<option ${bankState.unit === u ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select>
        <select class="chip" id="byear" aria-label="年份"><option value="">全部年份</option>${years.map((y) => `<option ${bankState.year === y ? 'selected' : ''}>${esc(y)}</option>`).join('')}</select>
        <select class="chip" id="btier" aria-label="层级"><option value="">全部层级</option>${tiers.map((t) => `<option ${bankState.tier === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
        <button class="chip" id="bclear">清除筛选</button>
        <span class="sp"></span>
        <label class="chip">导出版本 <select class="chip" id="bver" aria-label="导出版本"><option value="student" selected>学生版（不含答案）</option><option value="teacher">教师版（含评分点）</option></select></label>
        <button class="chip acc" id="bexp" title="把当前筛选出的这批题生成 A4 打印稿">导出 PDF</button>
        <span class="note" style="margin:0">命中 <b id="bhit">${num(filtered.length)}</b> 题</span>
       </div>
       <div id="qlist">${renderQs(filtered.slice(0, bankState.limit), filtered.length)}</div>`,
      'subjects');

    const rerun = () => vBank(bid);
    $('#bq').addEventListener('input', debounce((e) => { bankState.q = e.target.value.trim(); const f = d.questions.filter((q) => (!bankState.unit || (q.units || []).indexOf(bankState.unit) >= 0 || q.unit === bankState.unit) && (!bankState.tier || q.tier === bankState.tier) && (!bankState.year || String(q.year) === bankState.year) && (!bankState.q || matchQ(q, bankState.q))); $('#bhit').textContent = num(f.length); $('#qlist').innerHTML = renderQs(f.slice(0, bankState.limit), f.length); math($('#qlist')); }, 260));
    $('#bunit').addEventListener('change', (e) => { location.hash = e.target.value ? `#/bank/${bid}/${e.target.value}` : `#/bank/${bid}`; });
    $('#byear').addEventListener('change', (e) => { bankState.year = e.target.value; rerun(); });
    $('#btier').addEventListener('change', (e) => { bankState.tier = e.target.value; rerun(); });
    $('#bclear').addEventListener('click', () => { Object.assign(bankState, { unit: '', tier: '', year: '', q: '' }); location.hash = `#/bank/${bid}`; });
    $('#bexp').addEventListener('click', () => exportBank($('#bver').value));
  }

  const strip = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  function matchQ(q, s) {
    s = s.toLowerCase();
    return (q.qid || '').toLowerCase().includes(s) ||
      (q.tags || []).join(' ').toLowerCase().includes(s) ||
      strip(q.stem + ' ' + JSON.stringify(q.parts || [])).toLowerCase().includes(s);
  }
  function renderQs(list, total) {
    if (!list.length) return '<div class="empty">没有匹配的题目</div>';
    return list.map(questionCard).join('') +
      (total > list.length ? `<div class="bar"><button class="btn ghost" onclick="XTLMore()">再加载 ${Math.min(60, total - list.length)} 题（共 ${num(total)}）</button></div>` : '');
  }
  window.XTLMore = () => { bankState.limit += 60; vBank(bankState.bid); };

  function questionCard(q) {
    const tags = (q.tags || []).map((t) => `<span class="pill warn">${esc(t)}</span>`).join('');
    const units = (q.units || (q.unit ? [q.unit] : [])).map((u) => `<span class="pill">${esc(u)}</span>`).join('');
    const figs = figsBlock(q.figs);
    const parts = (q.parts || []).map((p, i) => `<p>${p.id ? `<b>(${esc(p.id)})</b> ` : ''}${raw(p.t || '')}${p.m ? ` <span class="pill">[${p.m}]</span>` : ''}</p>`).join('');
    /* qp = 题面扫描件，ms = 评分方案扫描件，数组元素是图片 URL（见 mediaSplit 注释） */
    const qpm = mediaSplit(q.qp);
    const msm = mediaSplit(q.ms);
    const qpText = qpm.texts.map((t) => `<div class="prose">${raw(t)}</div>`).join('');
    const qpImg = imgGroup(qpm.imgs, 'figs--doc');
    const msImgs = imgGroup(msm.imgs, 'figs--doc');
    const msText = msm.texts.map((t) => `<div class="prose">${raw(t)}</div>`).join('');
    const ans = (q.msPts || []).map((p, i) => `<div class="msp">${(p.ms || []).map((line) => {
      const m = /^([MAB]\d*)\s+([\s\S]*)$/.exec(line);
      return `<div class="k ${m ? m[1][0].toLowerCase() : ''}">${m ? esc(m[1]) : '·'}</div><div class="prose">${m ? raw(m[2]) : raw(line)}</div>`;
    }).join('')}</div>`).join('');
    const skm = q.skm ? Object.entries(q.skm).map(([k, v]) => `<span class="pill ok">${esc(k)} ${v}</span>`).join('') : '';
    const pdfs = [q.pdf && `<a class="pill acc" href="${esc(q.pdf)}" target="_blank" rel="noopener">试卷 PDF</a>`,
      q.msPdf && `<a class="pill" href="${esc(q.msPdf)}" target="_blank" rel="noopener">评分方案 PDF</a>`].join('');
    return `<article class="glass item" id="${esc(q.qid)}">
      <div class="hd">
        <span class="id">${esc(q.short || q.src || q.qid)}</span>
        ${q.marks ? `<span class="pill ok">${q.marks} 分</span>` : ''}
        ${q.tier ? `<span class="pill">${esc(q.tier)}</span>` : ''}${units}${tags}<span class="sp"></span>${pdfs}
      </div>
      ${q.stem ? `<div class="prose">${raw(q.stem)}</div>` : ''}${parts}${qpText}${qpImg}${figs}
      ${skm ? `<div class="bar" style="margin:10px 0 0">评分点映射 ${skm}</div>` : ''}
      ${ans ? `<details class="ans"><summary>官方评分点 / 答案（${(q.msPts || []).length} 段）</summary><div class="in">${ans}</div></details>` : ''}
      ${msImgs || msText ? `<details class="ans"><summary>评分方案原图${msm.imgs.length ? `（${msm.imgs.length} 张）` : ''}</summary><div class="in">${msImgs}${msText}</div></details>` : ''}
      ${!ans && !msImgs && !msText && q.msPdf ? `<div class="note">该题无展开的评分点，评分方案见上方 PDF 直链。</div>` : ''}
    </article>`;
  }

  /* ============================================================ 挑战题 */
  async function vChallenge(bid, unit) {
    loading();
    const list = await data('books/' + bid + '.challenge').catch(() => null);
    const M = await manifest();
    const b = M.books.find((x) => x.id === bid) || {};
    if (!list) return page(bid, '该科目没有挑战题', '', 'subjects');
    const shown = unit ? list.filter((q) => q.unit === unit) : list;
    NAVEXTRA = '<div class="nav-h">' + esc(bid) + ' 挑战题</div>' +
      uniq(list.map((q) => q.unit)).sort().map((u) =>
        `<a class="nav-i ${u === unit ? 'on' : ''}" href="#/challenge/${bid}/${u}">${esc(u)}<i>${num(list.filter((q) => q.unit === u).length)}</i></a>`).join('');
    page(`${esc(bid)} · 挑战题`, `${esc(b.label || '')} · 第三级训练 · 共 ${num(list.length)} 道${unit ? `，当前 ${esc(unit)} ${num(shown.length)} 道` : ''}
      <div class="bar"><a class="chip" href="#/challenge/${bid}">全部</a>${uniq(list.map((q) => q.unit)).sort().map((u) => `<a class="chip" href="#/challenge/${bid}/${u}">${esc(u)}</a>`).join('')}</div>`,
      shown.map((q) => challengeCard(q)).join('') || '<div class="empty">无</div>', 'subjects');
  }
  function challengeCard(q) {
    const blanks = (q.blanks || []).length ? `<div class="blanks">${q.blanks.map((bl) => `<span class="blank">${raw(bl.label)} → <b>${raw(bl.ans)}</b></span>`).join('')}</div>` : '';
    const figs = figsBlock(q.figs);
    const parts = (q.parts || []).map((p) => `<p>${p.id ? `<b>(${esc(p.id)})</b> ` : ''}${raw(p.t || '')}${p.m ? ` <span class="pill">[${esc(p.m)}]</span>` : ''}</p>`).join('');
    const rub = Array.isArray(q.rubric) && q.rubric.length ? `<div class="mslist">${q.rubric.map((r) =>
      `<div class="msp"><div class="k ${String(r.m || '').toLowerCase().startsWith('a') ? 'a' : String(r.m || '').toLowerCase().startsWith('b') ? 'b' : ''}">${esc((r.part ? '(' + r.part + ') ' : '') + (r.m || ''))}</div><div class="prose">${raw(r.t || '')}</div></div>`).join('')}</div>` : '';
    const sol = Array.isArray(q.solution) ? q.solution.map((s) => `<li class="prose">${raw(s)}</li>`).join('')
      : raw(q.solution || q.sol || '');
    const solBlk = sol ? (Array.isArray(q.solution)
      ? `<details class="ans"><summary>详解（${q.solution.length} 步）</summary><div class="in"><ol class="steps">${sol}</ol></div></details>`
      : `<details class="ans"><summary>详解</summary><div class="in prose">${sol}</div></details>`) : '';
    const head = [
      `<span class="id">${esc(q.id || '')}</span>`,
      q.unit && `<span class="pill">${esc(q.unit)}</span>`,
      q.d && `<span class="pill">${esc(q.d)}</span>`,
      q.mkey && `<span class="pill acc">${esc(q.mkey)}</span>`,
      q.marks && `<span class="pill ok">${esc(q.marks)} 分</span>`,
      q.style && `<span class="pill warn">${esc(q.style)}</span>`,
      q.kind && `<span class="pill">${esc(q.kind)}</span>`,
    ].filter(Boolean).join(' ');
    return `<article class="glass item">
      <div class="hd">${head}</div>
      <div class="prose">${raw(q.stem || q.q || '')}</div>${parts}${figs}${blanks}
      ${q.final ? `<div class="final-ans">答案：${raw(q.final)}</div>` : ''}
      ${rub ? `<details class="ans"><summary>评分细则（${q.rubric.length} 条 M/A/B）</summary><div class="in">${rub}</div></details>` : ''}
      ${(q.hints || []).length ? `<details class="ans"><summary>提示（${q.hints.length}）</summary><div class="in"><ul class="steps hints">${q.hints.map((h) => `<li class="prose">${raw(h)}</li>`).join('')}</ul></div></details>` : ''}
      ${solBlk}
      ${q.trick ? `<div class="mw">易错点：${raw(q.trick)}</div>` : ''}
    </article>`;
  }

  /* ============================================================ 基础训练出题器 */
  const DRILL_CACHE = {};
  const rng = (seed) => { let s = (seed >>> 0) || 123456789; return () => { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return s / 4294967296; }; };

  async function loadDrills(bid) {
    if (DRILL_CACHE[bid]) return DRILL_CACHE[bid];
    await loadScript('drills/_lib.js');
    window.P1_SKILL_DRILLS = {};
    const M = await manifest();
    const b = M.books.find((x) => x.id === bid) || { units: [] };
    for (const u of b.units) {
      await loadScript(`drills/${bid}/${u.id}.js`).catch(() => {});
    }
    return DRILL_CACHE[bid] = Object.assign({}, window.P1_SKILL_DRILLS);
  }

  async function vDrills(bid, unit) {
    loading();
    const SD = await loadDrills(bid).catch(() => ({}));
    const keys = Object.keys(SD).filter((k) => !unit || k.indexOf(unit + '-') === 0);
    if (!keys.length) return page(bid + ' · 基础训练出题器', '该科目没有出题器（drills）',
      '<div class="empty">回到 <a href="#/subject/' + bid + '">科目页</a></div>', 'subjects');
    NAVEXTRA = '<div class="nav-h">' + esc(bid) + ' 出题器</div>' +
      uniq(keys.map((k) => k.split('-')[0])).map((u) =>
        `<a class="nav-i ${u === unit ? 'on' : ''}" href="#/drills/${bid}/${u}">${esc(u)}<i>${num(keys.filter((k) => k.indexOf(u + '-') === 0).length)}</i></a>`).join('');
    page(`${esc(bid)} · 基础训练出题器`,
      `按方法生成题目：每题带答案与分步解法（生成器源码原样复刻，题目可无限重出）`,
      `<div class="bar">
         <a class="chip" href="#/drills/${bid}">全部方法</a>
         ${uniq(keys.map((k) => k.split('-')[0])).map((u) => `<a class="chip" href="#/drills/${bid}/${u}">${esc(u)}</a>`).join('')}
         <label class="chip">题量/方法 <select class="chip" id="dn" aria-label="每题量"><option>3</option><option selected>5</option><option>8</option><option>12</option></select></label>
         <label class="chip">层级 <select class="chip" id="dt" aria-label="层级"><option value="core" selected>核心 core</option><option value="plus">加强 plus</option></select></label>
         <button class="chip" id="dre">重新生成</button>
         <span class="sp"></span>
         <label class="chip">导出版本 <select class="chip" id="dver" aria-label="导出版本"><option value="student" selected>学生版（不含答案）</option><option value="teacher">教师版（含答案与解法）</option></select></label>
         <button class="chip acc" id="dexp" title="生成 A4 打印稿并调起浏览器「另存为 PDF」">导出 PDF</button>
       </div>
       <div id="dout"></div>`, 'subjects');
    const draw = () => {
      const n = Number($('#dn').value), tier = $('#dt').value;
      /* 记下这一批生成的题目：导出 PDF 必须出同一份卷子，而不是重新随机一遍 */
      LAST_DRILL = { bid, unit: unit || '', n, tier, sections: [] };
      $('#dout').innerHTML = keys.map((k) => {
        const d = SD[k];
        const gs = tier === 'plus' && (d.plusGens || []).length ? d.plusGens : (d.gens || []);
        if (!gs.length) return '';
        const items = [];
        for (let i = 0; i < n; i++) {
          const seed = (Math.floor(Math.random() * 1e9) >>> 0) + i;
          let it; try { it = gs[i % gs.length](rng(seed)); } catch (e) { continue; }
          items.push(it);
        }
        LAST_DRILL.sections.push({
          head: k,
          meta: [d.core && ('核心 ' + d.core), d.plus && ('加强 ' + d.plus), d.pace && (d.pace + 's/题')].filter(Boolean).join(' · '),
          items,
        });
        return `<h3>${esc(k)} <span class="pill">核心 ${d.core || '—'}</span>${d.plus ? `<span class="pill">加强 ${d.plus}</span>` : ''}${d.pace ? `<span class="pill">${d.pace}s/题</span>` : ''}</h3>` +
          items.map((it, i) => drillCard(k, i, it)).join('');
      }).join('');
      math($('#dout'));
    };
    ['dn', 'dt'].forEach((id) => $('#' + id).addEventListener('change', draw));
    $('#dre').addEventListener('click', draw);
    $('#dexp').addEventListener('click', () => exportDrills($('#dver').value));
    draw();
  }
  function drillCard(k, i, it) {
    const blanks = (it.blanks || []).map((bl, j) =>
      `<label class="row">${raw(bl.label)} <input data-ans="${esc(bl.ans)}" data-i="${j}" aria-label="答案 ${j + 1}"></label>`).join('');
    return `<div class="glass drill" data-seed="${i}">
        <div class="q prose">${i + 1}. ${raw(it.prompt || it.q || '')}</div>
        ${blanks ? `<div class="row">${blanks}<button class="btn" type="button" onclick="XTLCheck(this)">对答案</button></div>` : ''}
        ${(it.steps || []).length ? `<details class="ans"><summary>分步解法</summary><div class="in"><ol class="steps">${it.steps.map((s) => `<li class="prose">${raw(s)}</li>`).join('')}</ol></div></details>` : ''}
        ${(it.blanks || []).length ? `<details class="ans"><summary>答案</summary><div class="in"><div class="blanks">${it.blanks.map((bl) => `<span class="blank">${raw(bl.label)} <b>${raw(bl.ans)}</b></span>`).join('')}</div></div></details>` : ''}
      </div>`;
  }
  const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '').replace(/\\d?frac\{?(-?\w)\}?(\w)/g, '$1/$2').replace(/[{}]/g, '').replace(/^(\+|-)?0*(\d)(\.0+)?$/, '$2');
  window.XTLCheck = (btn) => {
    $$('.drill input', btn.closest('.drill')).forEach((inp) => {
      const ok = norm(inp.value) === norm(inp.dataset.ans) || inp.value.trim() === String(inp.dataset.ans).trim();
      inp.classList.toggle('ok', ok); inp.classList.toggle('no', !ok && !!inp.value);
    });
  };

  /* ============================================================ 导出 PDF
     走浏览器打印生成 A4：公式是 KaTeX 真排版、题图是原图，不截屏、不引入 jsPDF。
     学生版整份不含任何答案；教师版在学生卷之后追加「答案与解析」分页。 */
  const pad2 = (x) => String(x).padStart(2, '0');
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
  function toast(msg) {
    let t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toast._h); toast._h = setTimeout(() => t.classList.remove('on'), 3200);
  }

  async function printSheet(o) {
    let holder = document.getElementById('sheet');
    if (!holder) { holder = document.createElement('div'); holder.id = 'sheet'; document.body.appendChild(holder); }
    let no = 0;
    const secs = (o.sections || []).map((s) =>
      `<section class="sh-sec">${s.head ? '<h2>' + esc(s.head) + (s.meta ? '<small>' + esc(s.meta) + '</small>' : '') + '</h2>' : ''}` +
      (s.items || []).map((it) => { no += 1; return '<article class="sh-it"><div class="sh-no">' + no + '</div><div class="sh-bd">' + it + '</div></article>'; }).join('') +
      '</section>').join('');
    const ans = (o.answers && o.answers.length)
      ? '<section class="sh-sec sh-ans"><h2>答案与解析<small>对应前面 ' + o.answers.length + ' 题</small></h2>' +
      o.answers.map((a, i) => '<article class="sh-it"><div class="sh-no">' + (i + 1) + '</div><div class="sh-bd">' + a + '</div></article>').join('') +
      '</section>' : '';
    holder.innerHTML =
      '<header class="sh-hd"><div class="sh-brand">星图题库 · A LEVEL TOOLBOX</div><h1>' + esc(o.title) + '</h1>' +
      '<div class="sh-tag">' + esc(o.subtitle || '') + '</div>' +
      '<div class="sh-fill"><span>姓名 ____________</span><span>班级 ____________</span><span>日期 ' + esc(o.date || today()) + '</span><span>得分 ______</span></div></header>' +
      secs + ans +
      '<footer class="sh-ft">' + esc(o.footer || ('生成于 ' + today() + ' · ' + (o.answers && o.answers.length ? '教师版（含答案）' : '学生版（不含答案）'))) + '</footer>';
    /* 关键：容器若是 display:none，Chrome 不会去取里面的 loading=lazy 图片
       （实测 74 张只到 4 张，打印稿大面积留白）。准备阶段把它移出视口但保持可见。 */
    holder.classList.add('prepping');
    $$('#sheet img', holder).forEach((im) => { im.loading = 'eager'; });
    math(holder);
    /* 题图没加载完就打印会留空白块。按张数给等待预算，并把进度反馈出去，
       不然用户只看到「打印框怎么半天不出来」。 */
    const pend = $$('#sheet img', holder).filter((im) => !(im.complete && im.naturalWidth));
    if (pend.length) toast(`正在载入 ${pend.length} 张题图…`);
    const budget = Math.min(30000, 2500 + pend.length * 220);
    await Promise.race([
      Promise.all(pend.map((im) => new Promise((r) => { im.onload = im.onerror = r; }))),
      new Promise((r) => setTimeout(r, budget)),
    ]);
    const late = pend.filter((im) => !(im.complete && im.naturalWidth)).length;
    if (late) toast(`${late}/${pend.length} 张题图未就绪，打印稿可能留白；稍后再导出一次即可`);
    else if (pend.length) toast('题图就绪，正在打开打印稿…');
    const oldTitle = document.title;
    document.title = o.file || o.title;          // 浏览器用页面标题当 PDF 文件名
    document.body.classList.add('printing');
    await new Promise((r) => setTimeout(r, 150));
    const restore = () => {
      document.body.classList.remove('printing');
      holder.classList.remove('prepping');
      document.title = oldTitle;
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    window.print();
    setTimeout(restore, 120000);                 // 个别内核不触发 afterprint，兜底复原
  }

  /** 学生卷上的一道题：题干 + 留空的作答线（不是屏幕上的 input） */
  function drillBody(it) {
    const bl = (it.blanks || []).map((b, j) =>
      `<span class="sh-blank">${raw(b.label || '(' + (j + 1) + ')')}<i>____________</i></span>`).join('');
    return `<div class="prose">${raw(it.prompt || it.q || '')}</div>` + (bl ? `<div class="sh-blanks">${bl}</div>` : '');
  }
  /** 教师卷的答案项：填空答案 + 分步解法 */
  function drillAnswer(it) {
    const bl = (it.blanks || []).map((b, j) =>
      `<span class="sh-ansk">${raw(b.label || '(' + (j + 1) + ')')} = </span><b>${raw(b.ans)}</b>`).join('　');
    const st = (it.steps || []).length
      ? `<ol class="sh-steps">${it.steps.map((s) => `<li class="prose">${raw(s)}</li>`).join('')}</ol>` : '';
    return (bl ? `<div class="sh-ansline">${bl}</div>` : '') + st || '<span class="sh-na">该生成器未提供答案</span>';
  }

  function exportDrills(version) {
    const d = LAST_DRILL;
    const total = (d.sections || []).reduce((a, s) => a + s.items.length, 0);
    if (!total) return toast('还没有题目，先点「重新生成」');
    const sections = d.sections.map((s) => ({ head: s.head, meta: s.meta, items: s.items.map(drillBody) }));
    const answers = version === 'teacher' ? d.sections.flatMap((s) => s.items.map(drillAnswer)) : [];
    printSheet({
      title: `${d.bid} ${d.unit || '全部单元'} · 基础训练`,
      subtitle: `${total} 题 · 每方法 ${d.n} 题 · ${d.tier === 'plus' ? '加强层' : '核心层'}`,
      sections, answers,
      file: `星图出题_${d.bid}_${d.unit || 'all'}_${version === 'teacher' ? '教师版' : '学生版'}_${today()}`,
    });
  }

  /** 真题库导出：拿当前筛选并已渲染的这批题，复用 DOM 保证与页面所见一致 */
  function exportBank(version) {
    const cards = $$('#view article.item');
    if (!cards.length) return toast('当前列表为空，先放宽筛选条件');
    if (cards.length > 80) return toast(`一次最多导出 ${cards.length > 80 ? '80' : cards.length} 题（当前 ${cards.length}），请用单元/年份缩小范围`);
    const head = `${bankState.bid}${bankState.unit ? ' · ' + bankState.unit : ''} 真题选编`;
    const items = [], answers = [];
    cards.forEach((c) => {
      const clone = c.cloneNode(true);
      $$('details.ans', clone).forEach((x) => x.remove());
      $$('button', clone).forEach((x) => x.remove());
      /* 学生版必须连「评分方案 PDF」这个入口一起摘掉，否则打印稿等于告诉学生答案在哪 */
      if (version !== 'teacher') {
        $$('a', clone).forEach((a) => { if (/评分方案|mark ?scheme|MS_/i.test(a.textContent + ' ' + (a.getAttribute('href') || ''))) a.remove(); });
      }
      items.push(clone.innerHTML);
      if (version === 'teacher') {
        const box = document.createElement('div');
        $$('details.ans', c).forEach((dt) => {
          const n = dt.cloneNode(true); n.open = true; box.appendChild(n);
        });
        answers.push(box.innerHTML || '<span class="sh-na">该题无展开答案，见评分方案 PDF</span>');
      }
    });
    printSheet({
      title: head,
      subtitle: `${items.length} 题${bankState.q ? ' · 筛选「' + bankState.q + '」' : ''}${bankState.year ? ' · ' + bankState.year : ''}`,
      sections: [{ head: '', meta: '', items }],
      answers: version === 'teacher' ? answers : [],
      file: `星图真题_${bankState.bid}${bankState.unit ? '_' + bankState.unit : ''}_${version === 'teacher' ? '教师版' : '学生版'}_${today()}`,
    });
  }

  /* ============================================================ 电子宝典 */
  async function vBooks() {
    loading();
    const bs = await data('booksets');
    NAVEXTRA = '<div class="nav-h">宝典</div>' + bs.map((b) =>
      `<a class="nav-i" href="#/book/${b.id}/${(b.units[0] || {}).id || ''}">${esc(b.id)}<i>${b.units.length}</i></a>`).join('');
    page('电子宝典', `${bs.length} 套全系宝典 · ${num(bs.reduce((a, b) => a + b.units.filter((u) => u.html).length, 0))} 个单元页已离线镜像，PDF 直链保留`,
      `<div class="grid c2">${bs.map((b) => `<a class="glass card" href="#/book/${b.id}/${(b.units[0] || {}).id || ''}">
        <h4>${esc(b.id)}</h4><div class="en">${esc(b.subtitle || b.title || '')}</div>
        <div class="meta"><span class="pill">${b.units.length} 单元</span>
        ${b.allPdf ? `<span class="pill acc">全册 PDF ${(b.allSize / 1048576).toFixed(1)} MB</span>` : ''}
        ${b.updated ? `<span class="pill">${esc(b.updated)}</span>` : ''}</div></a>`).join('')}</div>`, 'books');
  }

  async function vBook(bid, uid) {
    loading();
    const bs = await data('booksets');
    const b = bs.find((x) => x.id === bid);
    if (!b) return vBooks();
    const u = b.units.find((x) => x.id === uid) || b.units[0] || {};
    NAVEXTRA = '<div class="nav-h">' + esc(bid) + '</div>' +
      b.units.map((x) => `<a class="nav-i ${x.id === u.id ? 'on' : ''}" href="#/book/${bid}/${x.id}">${esc(x.id)} ${esc(x.zh || '')}</a>`).join('');
    page(`${esc(bid)} · ${esc(u.zh || u.id)}`, `${esc(u.en || '')} · 宝典阅读器
      <div class="bar" style="margin:12px 0 0">${b.allPdf ? `<a class="chip" href="${esc(b.allPdf)}" target="_blank" rel="noopener">全册 PDF</a>` : ''}${u.pdf ? `<a class="chip" href="${esc(u.pdf)}" target="_blank" rel="noopener">本单元 PDF</a>` : ''}</div>`,
      u.html ? `<iframe class="frame" src="${esc(u.html)}" title="${esc(bid)} ${esc(u.id)}"></iframe>`
        : u.htmlUrl ? `<div class="bar"><a class="chip" href="${esc(u.htmlUrl)}" target="_blank" rel="noopener">在源站打开本单元宝典页</a></div>
            <iframe class="frame" src="${esc(u.htmlUrl)}" title="${esc(bid)} ${esc(u.id)}"></iframe>`
        : '<div class="empty">该单元没有 HTML 版宝典页</div>', 'books');
  }

  /* ============================================================ TMUA */
  async function vTmua(sub) {
    loading();
    const d = await data('tmua');
    const answered = d.items.filter((x) => x.answer).length;
    NAVEXTRA = '<div class="nav-h">TMUA</div><a class="nav-i" href="#/tmua">550 专项题<i>' + num(d.items.length) + '</i></a>' +
      (d.meta.galaxies || []).map((g) => `<a class="nav-i" href="#/tmua/g/${g.id}">${esc(g.name)}<i>${g.count}</i></a>`).join('') +
      '<div class="nav-h">模考</div>' + d.mocks.map((m) => `<a class="nav-i" href="#/tmua/m/${m.id}">${esc(m.title)}</a>`).join('');

    if (sub && sub[0] === 'g') {
      const g = (d.meta.galaxies || []).find((x) => x.id === sub[1]);
      if (!g) return vTmua();
      const byId = {}; d.items.forEach((x) => byId[x.id] = x);
      const cells = (g.cells || []).map((c) => {
        const items = (c.items || []).map((id) => byId[id]).filter(Boolean);
        return `<h3>${esc(c.name)} <span class="pill">${items.length} 题</span>${(c.moves || []).length ? `<span class="pill warn">${esc((c.moves || []).join(' / '))}</span>` : ''}</h3>` +
          items.map((it) => tmuaCard(it)).join('');
      }).join('');
      return page(`TMUA · ${esc(g.name)}`, `${esc(g.id)} · ${g.count} 题 · ${g.section} · ${g.hard_count || 0} 道困难`, cells, 'tmua');
    }
    if (sub && sub[0] === 'm') {
      const m = d.mocks.find((x) => x.id === sub[1]);
      if (!m) return vTmua();
      const body = (m.doc && m.doc.papers || []).map((p) => {
        const items = (p.items || []).map((it) => ({
          id: it.id, stem: it.stem, choices: it.choices, topic: '', difficulty: '',
          answer: it.answer, solution: it.solution, why: it.why, origin: it.origin,
        }));
        return `<h3>Paper ${p.paper} · ${p.minutes} 分钟 · ${items.length} 题</h3>` + items.map((it) => tmuaCard(it)).join('');
      }).join('') || '<div class="empty">模考正文未抓到</div>';
      return page(`TMUA · ${esc(m.title)}`, `${esc(m.kind)} · ${(m.papers || []).join(' + ')} 题`, body, 'tmua');
    }

    const byTopic = {}; d.items.forEach((x) => { (byTopic[x.topic_zh || x.topic || '未分类'] = byTopic[x.topic_zh || x.topic || '未分类'] || []).push(x); });
    const body = `
      <div class="tiles">
        <div class="stat glass champ"><b>${num(d.items.length)}</b><span>专项题</span></div>
        <div class="stat glass"><b>${num(answered)}</b><span>已含答案</span></div>
        <div class="stat glass"><b>${num(d.mocks.length)}</b><span>限时模考</span></div>
        <div class="stat glass"><b>${num((d.meta.galaxies || []).length)}</b><span>方法星系</span></div>
      </div>
      <div class="bar"><input id="tq" class="chip" style="min-width:240px" placeholder="搜索题干 / 编号" aria-label="TMUA 搜索"></div>
      <div id="tlist">${d.items.slice(0, 40).map((x) => tmuaCard(x)).join('')}</div>`;
    page('TMUA · 英国名校数学入学考试',
      `550 道方法断点专项题（含答案、详解与逐个错误选项的错因）+ ${d.mocks.length} 套限时模考`, body, 'tmua');
    $('#tq').addEventListener('input', debounce((e) => {
      const s = e.target.value.trim().toLowerCase();
      $('#tlist').innerHTML = (s ? d.items.filter((x) => strip(x.stem).toLowerCase().includes(s) || (x.id || '').toLowerCase().includes(s) || (x.hint || '').includes(s)) : d.items)
        .slice(0, 60).map((x) => tmuaCard(x)).join('') || '<div class="empty">无匹配</div>';
      math($('#tlist'));
    }, 250));
  }
  function tmuaCard(it) {
    const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
    const choices = (it.choices || []).map((c, i) =>
      `<li>${letters[i] === it.answer ? '<b style="color:var(--ok)">' + letters[i] + '</b>' : letters[i]} · ${raw(c)}</li>`).join('');
    const why = it.why ? Object.entries(it.why).filter(([, v]) => v).map(([k, v]) =>
      `<p><span class="pill warn">${k}</span> ${raw(v)}</p>`).join('') : '';
    return `<article class="glass item">
      <div class="hd"><span class="id">${esc(it.id)}</span>
        ${it.topic_zh ? `<span class="pill">${esc(it.topic_zh)}</span>` : ''}
        ${it.section ? `<span class="pill">${esc(it.section)}</span>` : ''}
        ${it.tier ? `<span class="pill acc">${esc(it.tier)}</span>` : ''}
        ${it.difficulty ? `<span class="pill">难度 ${it.difficulty}</span>` : ''}
        ${it.cell ? `<span class="pill">${esc(it.cell)}</span>` : ''}${it.origin ? `<span class="pill">源 ${esc(it.origin)}</span>` : ''}</div>
      <div class="prose">${raw(it.stem)}</div>
      ${choices ? `<ol style="padding-left:22px;margin:8px 0">${choices}</ol>` : ''}
      ${it.hint ? `<p class="note">提示：${esc(it.hint)}</p>` : ''}
      ${(it.answer || it.solution) ? `<details class="ans"><summary>答案${it.answer ? ' · ' + it.answer : ''}</summary>
        <div class="in">${it.answer ? `<p>正确选项 <b style="color:var(--ok)">${esc(it.answer)}</b></p>` : ''}
        ${it.solution ? `<div class="prose">${raw(it.solution)}</div>` : ''}
        ${why ? `<h4 style="font-size:14px;margin:12px 0 4px">各选项错因</h4>${why}` : ''}</div></details>` : ''}
    </article>`;
  }

  /* ============================================================ STEP（通用文档渲染器） */
  const LAYERS = ['basic', 'advanced', 'regular', 'hard', 'gaps', 'beyond'];
  const LAYER_ZH = { basic: '基础', advanced: '进阶', regular: '常规真题', hard: '难题', beyond: '拓展', gaps: '断层补强' };
  const COLLECTIONS = ['examples', 'practice', 'items', 'mandatory', 'optional', 'demos', 'papers',
    'basic_new', 'advanced_new', 'hard_not_used'];
  const FIELD_ZH = {
    question_tex: '题目', lead: '引导', lead_in: '引入', explain: '解析', answer: '答案',
    steps: '分步解法', math_notes: '推导过程', must_write: '必须写出的关键步骤', mark_scheme: '评分方案',
    final_answers: '最终答案', final_answer: '最终答案', ms_ref: '评分依据', why_chosen: '为什么选这题',
    stuck_point: '常见卡点', takeaway_tex: '要点', solution_tex: '解析', solution_zh: '解析',
    concept_tex: '概念说明', signal_tex: '识别信号', trap_tex: '失分点（评分口径）', source: '来源',
    difficulty: '难度', marks: '分值', paper: '试卷', tier: '层级', choices: '选项', notes: '备注',
    note: '说明', title: '标题', scope: '适用范围', covers: '覆盖', zones: '分区', parts_used: '用到的部分',
    core_step_tex: '核心一步', tag: '标签', diff: '差异', checks: '校验', check_py: '可执行校验',
    Breakdown: '拆解', what_is_harder: '难在哪里', value: '取值', tex: '式子', q: '问题', stem: '题干',
    label: '标注', part: '小问', part_label: '小问', part_q_tex: '小问题干', name: '名称',
    practice: '练习', items: '题目', mandatory: '必做', optional: '选做', demos: '示范题',
    papers: '整卷', examples: '例题', techniques: '方法', technique: '方法', id: '编号', key: '选项',
    basic_new: '新增基础题', advanced_new: '新增进阶题', hard_not_used: '未采用的难题',
    basic_practice_missing: '基础练习缺口', advanced_practice_missing: '进阶练习缺口',
    marking: '判分方式', closed_form_tex: '答案', lineage: '编排沿革', from_baodian: '宝典来源',
    subtitle: '副标题', kind: '类型', quick_examples: '速练', why_wrong: '错因', answer_tex: '答案',
  };
  const zh = (k) => FIELD_ZH[k] || k;
  const isQ = (v) => !!v && typeof v === 'object' && !Array.isArray(v) &&
    (v.question_tex || v.stem || v.q || (v.title && (v.tex || v.note || v.answer || v.steps)));

  /** 递归渲染任意结构，保证源数据字段一个都不丢 */
  function docNode(key, v, depth) {
    if (v == null || v === '') return '';
    if (typeof v === 'number' || typeof v === 'boolean') return fieldRow(key, esc(String(v)));
    if (typeof v === 'string') return fieldRow(key, `<div class="prose">${raw(v)}</div>`);
    if (Array.isArray(v)) {
      if (!v.length) return '';
      if (v.every((x) => typeof x === 'string')) return fieldRow(key, `<ul>${v.map((x) => `<li class="prose">${raw(x)}</li>`).join('')}</ul>`);
      return `<h4 class="sec-h">${esc(zh(key))} <span class="pill">${v.length}</span></h4>` +
        v.map((x) => (isQ(x) ? stepQuestion(x, depth + 1) : docNode(key, x, depth + 1))).join('');
    }
    if (isQ(v)) return stepQuestion(v, depth + 1);
    const inner = Object.keys(v).filter((k) => k !== 'island_id').map((k) => docNode(k, v[k], depth + 1)).join('');
    return `<div class="subdoc">${inner}</div>`;
  }
  const fieldRow = (k, html) => `<div class="frow"><span class="fk">${esc(zh(k))}</span><div class="fv">${html}</div></div>`;

  function stepQuestion(q, depth) {
    const handled = new Set(['question_tex', 'lead', 'lead_in', 'steps', 'choices', 'answer', 'explain',
      'solution_tex', 'solution_zh', 'final_answers', 'final_answer', 'mark_scheme', 'quick_examples',
      'id', 'source', 'paper', 'difficulty', 'marks', 'tier', 'ms_ref', 'techniques', 'technique', 'title']);
    const head = [
      q.id && `<span class="id">${esc(q.id)}</span>`,
      q.title && `<b>${esc(q.title)}</b>`,
      q.source && `<span class="pill warn">${esc(q.source)}</span>`,
      q.paper && `<span class="pill">STEP ${esc(q.paper)}</span>`,
      q.marks && `<span class="pill ok">${esc(q.marks)} 分</span>`,
      q.difficulty && `<span class="pill">难度 ${esc(q.difficulty)}</span>`,
      q.tier && `<span class="pill">${esc(q.tier)}</span>`,
      (q.techniques || (q.technique ? [q.technique] : [])).map((t) => `<span class="pill">${esc(t)}</span>`).join(''),
      q.ms_ref && `<span class="pill">评分 ${esc(q.ms_ref)}</span>`,
    ].filter(Boolean).join(' ');
    const body = [
      q.question_tex && `<div class="prose qtext">${raw(q.question_tex)}</div>`,
      (q.lead || q.lead_in) && `<div class="lead">${raw(q.lead || q.lead_in)}</div>`,
      Array.isArray(q.choices) && q.choices.length ? `<ol class="choices">${q.choices.map((c) => {
        const key = typeof c === 'string' ? '' : (c.key || '');
        const tex = typeof c === 'string' ? c : (c.tex || c.text || '');
        const right = q.answer && (q.answer.value === key || q.answer.closed_form_tex === key);
        return `<li>${right ? '<b class="ok">' : '<span>'}${esc(key)} · ${raw(tex)}${right ? '</b>' : '</span>'}</li>`;
      }).join('')}</ol>` : '',
      Array.isArray(q.steps) && q.steps.length ? `<details class="ans" open><summary>分步解法（${q.steps.length} 段）</summary><div class="in">${q.steps.map(stepPart).join('')}</div></details>` : '',
      q.answer ? `<details class="ans"><summary>答案</summary><div class="in">${typeof q.answer === 'object' ? docNode('answer', q.answer, 2) : `<div class="prose">${raw(q.answer)}</div>`}</div></details>` : '',
      (q.final_answers || q.final_answer) ? fieldRow('final_answers', `<div class="prose">${raw(typeof q.final_answers === 'string' ? q.final_answers : JSON.stringify(q.final_answers || q.final_answer, null, 1).replace(/^"|"$/g, ''))}</div>`) : '',
      q.mark_scheme ? `<details class="ans"><summary>评分方案</summary><div class="in">${docNode('mark_scheme', q.mark_scheme, 2)}</div></details>` : '',
      q.explain ? `<details class="ans"><summary>解析</summary><div class="in prose">${raw(q.explain)}</div></details>` : '',
      (q.solution_tex || q.solution_zh) ? `<details class="ans"><summary>解析</summary><div class="in prose">${raw(q.solution_tex || q.solution_zh)}</div></details>` : '',
      (q.quick_examples || []).length ? `<details class="ans"><summary>速练（${q.quick_examples.length}）</summary><div class="in">${q.quick_examples.map((e) => stepQuestion(e, 2)).join('')}</div></details>` : '',
      Object.keys(q).filter((k) => !handled.has(k) && q[k] != null && q[k] !== '').map((k) => docNode(k, q[k], 1)).join(''),
    ].filter(Boolean).join('');
    return `<article class="glass item q${depth || 1}">${head ? `<div class="hd">${head}</div>` : ''}${body}</article>`;
  }
  function stepPart(s) {
    if (typeof s !== 'object') return `<div class="prose">${raw(s)}</div>`;
    return `<div class="spart">
      ${[s.part, s.part_label].filter(Boolean).length ? `<div class="sph">${esc([s.part, s.part_label].filter(Boolean).join(' · '))}</div>` : ''}
      ${s.part_q_tex ? `<div class="prose note">${raw(s.part_q_tex)}</div>` : ''}
      ${s.name ? `<div class="spn">${esc(s.name)}${s.mark ? ` <span class="pill ok">${esc(s.mark)}</span>` : ''}</div>` : ''}
      ${s.math_notes ? `<div class="prose">${raw(s.math_notes)}</div>` : ''}
      ${s.must_write ? `<div class="mw">必须写出：${raw(s.must_write)}</div>` : ''}
      ${s.note ? `<div class="prose note">${raw(s.note)}</div>` : ''}
      ${Object.keys(s).filter((k) => !['part', 'part_label', 'part_q_tex', 'name', 'mark', 'math_notes', 'must_write', 'note'].includes(k)).map((k) => docNode(k, s[k], 3)).join('')}
    </div>`;
  }

  async function vStep(island) {
    loading();
    const list = await data('step');
    NAVEXTRA = '<div class="nav-h">STEP 星岛</div>' + list.map((x) =>
      `<a class="nav-i ${x.id === island ? 'on' : ''}" href="#/step/${x.id}">${esc(x.name)}<i>${num(x.total)}</i></a>`).join('');
    if (island) {
      const d = await data('step/' + island).catch(() => null);
      if (!d) return vStep();
      const body = LAYERS.map((k) => {
        const v = d[k];
        if (!v) return '';
        const tech = v.techniques || [];
        const cols = COLLECTIONS.filter((c) => Array.isArray(v[c]) && v[c].length);
        const rest = Object.keys(v).filter((c) => c !== 'techniques' && !COLLECTIONS.includes(c) && v[c] != null && v[c] !== '');
        if (!tech.length && !cols.length && !rest.length) return '';
        return `<h2 id="${k}">${LAYER_ZH[k] || k} <span class="pill">${tech.length} 方法</span>${cols.map((c) => `<span class="pill acc">${esc(zh(c))} ${v[c].length}</span>`).join('')}</h2>
          ${tech.length ? `<div class="grid c2">${tech.map((t) => `<div class="glass item"><h4 style="margin:0 0 6px">${esc(t.name)} <span class="pill">${esc(t.id)}</span></h4>
            <div class="prose note" style="font-size:14px;color:var(--muted)">${raw(t.scope || t.note || '')}</div>
            ${Object.keys(t).filter((x) => !['id', 'name', 'scope', 'note'].includes(x)).map((x) => docNode(x, t[x], 2)).join('')}</div>`).join('')}</div>` : ''}
          ${cols.map((c) => `<h3>${esc(zh(c))} · ${v[c].length}</h3>${v[c].map((x) => stepQuestion(x, 1)).join('')}`).join('')}
          ${rest.map((c) => docNode(c, v[c], 1)).join('')}`;
      }).join('');
      return page(`STEP · ${esc(d.name)}`, `${esc(d.subtitle || '')} 星岛 ${esc(d.island_id)}${d.from_baodian ? ' · 宝典来源 ' + esc(d.from_baodian) : ''}
        ${d.lineage ? `<div class="prose note">${raw(d.lineage)}</div>` : ''}`, body, 'step');
    }
    const total = sum(list.map((x) => x.total || 0));
    page('STEP 2 & STEP 3 专题星岛', `剑桥数学入学考试 · ${list.length} 个专题星岛 · 共 ${num(total)} 道题与练习 · 五层递进`,
      `<div class="grid c2">${list.map((x) => `<a class="glass card" href="#/step/${x.id}">
        <h4>${esc(x.name)}</h4><div class="en">${esc(x.subtitle || x.id)}${x.from_baodian ? ' · 宝典 ' + esc(x.from_baodian) : ''}</div>
        <div class="meta">${LAYERS.map((k) => x.counts[k] ? `<span class="pill">${LAYER_ZH[k]} ${x.counts[k]}</span>` : '').join('')}
        <span class="pill acc">${x.techniques} 方法</span></div></a>`).join('')}</div>`, 'step');
  }

  /* ============================================================ 牛剑面试 */
  async function vInterview(gid) {
    loading();
    const idx = await data('interview');
    NAVEXTRA = '<div class="nav-h">面试星系</div>' + (idx.galaxies || []).map((g) =>
      `<a class="nav-i ${g.id === gid ? 'on' : ''}" href="#/interview/${g.id}">${esc(g.name)}<i>${g.total}</i></a>`).join('');
    if (gid) {
      const g = await data('interview/' + gid).catch(() => null);
      if (!g) return vInterview();
      const core = (g.core || []).map((c) => ivCard(c, '核心')).join('');
      const clusters = (g.clusters || []).map((c) => `<h2>${esc(c.name || c.id || '')} <span class="pill">${(c.items || []).length} 题</span></h2>
        ${(c.items || []).map((x) => ivCard(x)).join('')}`).join('');
      return page(`面试 · ${esc(g.name)}`, `${esc(g.subtitle || '')} · ${g.total} 题（${(g.core || []).length} 核心）· ${(g.clusters || []).length} 个簇`,
        `<h2>核心题</h2>${core}${clusters}`, 'interview');
    }
    page('牛剑数学面试训练', `${idx.galaxies.length} 大星系 · ${num(idx.galaxies.reduce((a, g) => a + (g.total || 0), 0))} 道思维题（证明、思路点评与解析）`,
      `<div class="grid c3">${idx.detail.map((g) => `<a class="glass card" href="#/interview/${g.id}">
        <h4>${esc(g.name)}</h4><div class="en">${esc(g.subtitle || '')}</div>
        <div class="meta"><span class="pill acc">${num(g.total)} 题</span><span class="pill">${g.core} 核心</span>
        <span class="pill">${g.clusters} 簇</span></div></a>`).join('')}</div>`, 'interview');
  }
  /** 面试题：core 条目自带答案与解析，cluster 条目由 /api/item + /reveal 补全 */
  function ivCard(x, badge) {
    if (x._indexOnly) {
      return `<article class="glass item">
        <div class="hd"><span class="id">${esc(x.id)}</span>${x.tier ? `<span class="pill">${esc(x.tier)}</span>` : ''}
          <b>${esc(x.title || '')}</b></div>
        <div class="note">该题只有索引（源站详情接口未返回正文）。</div></article>`;
    }
    const head = [
      badge && `<span class="pill acc">${badge}</span>`,
      x.id && `<span class="id">${esc(x.id)}</span>`,
      (x.title_zh || x.title) && `<b>${esc(x.title_zh || x.title)}</b>`,
      x.tier && `<span class="pill">${esc(x.tier)}</span>`,
      x.interaction && `<span class="pill">${esc(x.interaction)}</span>`,
      x.technique_zh && `<span class="pill warn">${esc(x.technique_zh)}</span>`,
    ].filter(Boolean).join(' ');
    const opts = x.mcq && (x.mcq.options || []);
    const tail = Object.keys(x).filter((k) => !['id', 'title', 'title_zh', 'tier', 'interaction',
      'technique_zh', 'statement_tex', 'answer', 'solution_zh', 'takeaway_zh', 'examples', 'mcq',
      'fills', 'steps', 'hints', 'explanation_zh', 'reveal_extra', '_indexOnly', 'cluster', 'galaxy',
      'figures', 'image', 'answer_mode', 'status', 'solved', 'total', 'kind', 'name', 'items',
      'core', 'clusters', 'subtitle', 'color', 'scope'].includes(k) && x[k] != null && x[k] !== '').map((k) => docNode(k, x[k], 1)).join('');
    return `<article class="glass item">
      <div class="hd">${head}</div>
      ${x.statement_tex ? `<div class="prose qtext">${raw(x.statement_tex)}</div>` : ''}
      ${figsBlock([].concat(x.figures || []).concat(x.image ? [x.image] : []).filter(Boolean))}
      ${x.takeaway_zh ? `<div class="lead">${raw(x.takeaway_zh)}</div>` : ''}
      ${opts && opts.length ? `<ol class="choices">${opts.map((o) => `<li>${esc(o.label || o.id)} · ${raw(o.text_tex || o.tex || '')}</li>`).join('')}</ol>` : ''}
      ${x.answer ? `<p>结论：<b style="color:var(--ok)">${raw(x.answer)}</b></p>` : ''}
      ${x.fills && (x.fills.items || []).length ? `<div class="blanks">${x.fills.items.map((f) => `<span class="blank">${raw(f.label_tex || f.label || '')}</span>`).join('')}</div>` : ''}
      ${Array.isArray(x.steps) && x.steps.length ? `<details class="ans"><summary>分步（${x.steps.length} 段）</summary><div class="in">${x.steps.map(stepPart).join('')}</div></details>` : ''}
      ${x.technique_zh && x.scope ? `<div class="prose note">${raw(x.scope)}</div>` : ''}
      ${x.solution_zh ? `<details class="ans"><summary>参考解析</summary><div class="in prose">${raw(x.solution_zh)}</div></details>` : ''}
      ${x.explanation_zh ? `<details class="ans"><summary>讲解与选项分析</summary><div class="in prose">${raw(x.explanation_zh)}</div></details>` : ''}
      ${(x.hints || []).length ? `<details class="ans"><summary>提示（${x.hints.length}）</summary><div class="in"><ul class="steps hints">${x.hints.map((h) => `<li class="prose">${raw(h)}</li>`).join('')}</ul></div></details>` : ''}
      ${(x.examples || []).length ? `<details class="ans"><summary>同类题（${x.examples.length}）</summary><div class="in">${x.examples.map((e) => `<div class="sec"><div class="prose">${raw(e.statement_tex || e.question_tex || '')}</div>${e.answer ? `<p>答案 <b style="color:var(--ok)">${raw(e.answer)}</b></p>` : ''}${e.solution_zh ? `<div class="prose note">${raw(e.solution_zh)}</div>` : ''}</div>`).join('')}</div></details>` : ''}
      ${x.reveal_extra && Object.keys(x.reveal_extra).length ? docNode('reveal_extra', x.reveal_extra, 1) : ''}
      ${tail}
    </article>`;
  }

  /* ============================================================ 真题卷目录 */
  async function vPapers(bid) {
    loading();
    const ps = await data('papers');
    const M = await manifest();
    const list = bid ? ps.filter((p) => p.book === bid) : ps;
    NAVEXTRA = '<div class="nav-h">真题卷</div><a class="nav-i" href="#/papers">全部<i>' + num(ps.length) + '</i></a>' +
      uniq(ps.map((p) => p.book)).map((b) => `<a class="nav-i ${b === bid ? 'on' : ''}" href="#/papers/${b}">${esc(b)}<i>${num(ps.filter((p) => p.book === b).length)}</i></a>`).join('');
    page(bid ? `${esc(bid)} · 真题卷目录` : '真题卷目录',
      `${num(list.length)} 张试卷 · 讲义里的每道题都指回这里的 QP / MS 原件
       <div class="bar" style="margin:12px 0 0">${bid ? '<a class="chip" href="#/papers">全部科目</a>' : ''}<button class="chip" id="csv">导出 CSV</button><span class="note" style="margin:0">组卷排印时可直接把这批编号贴到讲义里</span></div>`,
      `<table class="list"><thead><tr><th>科目</th><th>卷</th><th>年份</th><th>季</th><th>题数</th><th>满分</th><th>原件</th></tr></thead>
       <tbody>${list.map((p) => `<tr>
         <td><a href="#/papers/${p.book}">${esc(p.book)}</a></td>
         <td>${esc(p.full || p.name || p.id)}</td><td>${esc(p.year || '')}</td><td>${esc(p.season || '')}</td>
         <td>${p.q}</td><td>${p.marks || ''}</td>
         <td>${p.pdf ? `<a href="${esc(p.pdf)}" target="_blank" rel="noopener">QP</a>` : ''}${p.msPdf ? ` · <a href="${esc(p.msPdf)}" target="_blank" rel="noopener">MS</a>` : ''}</td>
       </tr>`).join('')}</tbody></table>`, 'papers');
    $('#csv').addEventListener('click', () => {
      const head = ['book', 'board', 'id', 'paper', 'year', 'season', 'questions', 'marks', 'qp_url', 'ms_url'];
      const rows = list.map((p) => [p.book, p.board, p.id, p.full || p.name, p.year, p.season, p.q, p.marks, p.pdf || '', p.msPdf || '']);
      const csv = '' + [head, ...rows]
        .map((r) => r.map((c) => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      a.download = (bid ? bid + '-' : '') + 'xingtu-papers.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    });
  }

  /* ============================================================ 平台资料 */
  async function vDocs() {
    loading();
    const P = await data('platform').catch(() => ({}));
    const tab = (location.hash.match(/tab=([\w-]+)/) || [])[1] || 'full';
    const pre = (t) => `<pre style="white-space:pre-wrap;font:13px/1.7 var(--mono);margin:0">${esc(t)}</pre>`;
    const body = {
      full: pre(P['llms-full.txt'] || '未抓到 llms-full.txt'),
      guide: pre(P['llms.txt'] || '未抓到 llms.txt'),
      facts: pre(P['ai-facts.json'] || '未抓到 ai-facts.json'),
    }[tab];
    page('平台资料', '源站公开的官方知识库：全景介绍、27 科双语大纲、机器可读档案',
      `<div class="tabs">${[['guide', 'llms.txt 指南'], ['full', 'llms-full.txt 完整知识库'], ['facts', 'ai-facts.json 结构化档案']]
        .map(([k, l]) => `<a class="chip ${k === tab ? '' : ''}" href="#/docs?tab=${k}" aria-pressed="${k === tab}">${l}</a>`).join('')}</div>
       <div class="glass item" style="max-height:70vh;overflow:auto">${body}</div>`, 'docs');
  }

  /* ============================================================ 复刻说明 */
  async function vAbout() {
    loading();
    const M = await manifest(); const s = M.stats;
    page('复刻说明', '这份 Project 从哪里来、装了什么、怎么更新', `
      <h2>来源与范围</h2>
      <p>内容取自星图（Xingtu Starmap）在线平台 <code>${esc(M.source)}</code>，用账号会话读取平台自身公开的静态资源与数据接口，
      再规范化成本项目的数据层。按需求<b>排除了偏排课的教务内容</b>：${esc(M.excluded.join('、'))}。</p>
      <h2>装了什么</h2>
      <table class="list"><tbody>
        <tr><td>科目与单元</td><td>${s.books} 科 · ${s.units} 个单元（星图地图配置与双语考点名）</td></tr>
        <tr><td>单元讲义</td><td>${s.units} 份 · ${num(s.handoutSections)} 个小节（知识区 → 方法 → 讲解 + 表格 + 易错点）</td></tr>
        <tr><td>讲义内嵌练习</td><td>${num(s.handoutDrills)} 条填空练（[[答案]] 语法已展开）</td></tr>
        <tr><td>真题库</td><td>${num(s.bankQuestions)} 题，其中 ${num(s.bankMarked)} 题带官方评分点（M/A/B 码）</td></tr>
        <tr><td>挑战题</td><td>${num(s.challengeQuestions)} 题（含答案、提示与详解）</td></tr>
        <tr><td>基础训练出题器</td><td>${s.drillUnits} 个单元生成器源码（DLIB + 种子随机），运行时可无限出题并给分步解</td></tr>
        <tr><td>电子宝典</td><td>${s.bookSets} 套 · ${s.bookUnitPages} 个单元页离线镜像 · ${s.bookPdfLinks} 个 PDF 直链</td></tr>
        <tr><td>真题卷</td><td>${num(s.pastPapers)} 张 · ${num(s.paperPdfs)} 个 QP 直链（另含 MS 直链）</td></tr>
        <tr><td>题图</td><td>${num(s.figures)} 张截图已落地到 <code>q/</code></td></tr>
        <tr><td>TMUA</td><td>${num(s.tmuaItems)} 专项题（${num(s.tmuaAnswered)} 带答案与错因）+ ${s.tmuaMocks} 套模考</td></tr>
        <tr><td>STEP</td><td>${s.stepIslands} 个专题星岛 · ${num(s.stepTechniques)} 条方法 · ${num(s.stepExamples)} 条例题</td></tr>
        <tr><td>牛剑面试</td><td>${s.interviewGalaxies} 大星系 · ${num(s.interviewItems)} 题</td></tr>
      </tbody></table>
      <h2>两个版本</h2>
      <table class="list"><tbody>
        <tr><td><b>部署版</b>（你现在看的这个）</td><td>约 40 MB，只含文本资料与出题器源码；题图、宝典页、PDF 走源站直链。${MIRROR ? '' : '<span class="pill">当前</span>'}</td></tr>
        <tr><td><b>离线镜像版</b></td><td>约 210 MB（含 PDF 可到 1 GB），题图与宝典页全部落地，断网可用。生成：<code>node tools/make-offline.mjs</code>，默认落在仓库的 <code>offline/xingtu-library/</code>（不入库、不部署）。</td></tr>
      </tbody></table>
      <p class="note">判别方式是哨兵文件 <code>data/mirror.js</code>：存在就用本地资源，不存在就改写成源站整链；图片另有 onerror 回落。</p>
      <h2>更新方式</h2>
      <ol><li>用 <code>.scrape/xt/</code> 下的 crawl_*.py 重新抓取（脚本按文件存在与否断点续跑）</li>
      <li><code>node projects/xingtu-library/tools/build.mjs</code> 重建部署版数据层</li>
      <li>需要更新本地备份时：<code>node projects/xingtu-library/tools/make-offline.mjs</code></li>
      <li><code>npm run build</code> 会把 projects/ 一并复制进 dist/</li></ol>
      <h2>没有本地化的部分</h2>
      <p>真题 PDF、评分方案 PDF 与宝典 PDF 仍是源站 CDN 直链（内容寻址 URL，公开免费下载）。
      要全部离线：跑 <code>tools/mirror-pdfs.py</code> 批量落地，再把链接前缀改掉即可。</p>
      <h2>源站侧的边界</h2>
      <p>TMUA 的 ${num(s.tmuaMocks)} 套模考复刻了完整题干与选项，但<b>答案不在库里</b>：源站把模考答案放在
      学生提交与判分流程内，当前账号的 check / submit 接口都不返回答案，模考题目的 origin 编号也不在可取的
      item 集合里。相比之下 ${num(s.tmuaItems)} 道专项题的答案、详解与逐个错误选项的错因是完整的。
      牛剑面试 ${num(s.interviewItems)} 题里，core 条目自带答案与解析，其余索引题通过逐题 reveal 补全。</p>
      <p class="note">交付前自检：<code>node tools/verify.mjs</code>（数据完整性与站内引用一致性）。</p>`, 'about');
  }

  /* ============================================================ 搜索 */
  async function vSearch(q) {
    loading();
    const M = await manifest();
    const hits = [];
    const push = (where, href, txt) => { if (hits.length < 120) hits.push({ where, href, txt }); };
    for (const b of M.books) {
      (b.handouts || []).forEach((h) => {
        if ((h.zh + ' ' + h.en + ' ' + (h.topics || []).join(' ')).toLowerCase().includes(q.toLowerCase()))
          push(`${b.id} ${h.id}`, `#/unit/${b.id}/${h.id}`, `${h.zh} · ${h.en}`);
      });
    }
    const banks = M.books.filter((b) => b.bankQuestions).map((b) => data('books/' + b.id + '.bank'));
    const banksR = await Promise.all(banks);
    banksR.forEach((d, i) => {
      const b = M.books.filter((x) => x.bankQuestions)[i];
      for (const x of d.questions) {
        if (strip(x.stem + ' ' + JSON.stringify(x.parts || []) + ' ' + (x.tags || []).join(' ')).toLowerCase().includes(q.toLowerCase())) {
          push(`${b.id} · ${x.qid}`, `#/bank/${b.id}`, strip(x.stem || JSON.stringify(x.parts || [])).slice(0, 160));
          if (hits.length > 120) break;
        }
      }
    });
    page('搜索', `关键词「${esc(q)}」 · 命中 ${hits.length}${hits.length >= 120 ? '+' : ''} 条（科目、讲义与题库）`,
      hits.map((h) => `<a class="glass hit" href="${h.href}"><div class="where">${esc(h.where)}</div><div class="txt">${esc(h.txt)}</div></a>`).join('') || '<div class="empty">没有命中</div>', 'subjects');
  }

  /* ============================================================ 路由 */
  const routes = [
    [/^\/?$/, () => vOverview()],
    [/^\/subjects$/, () => vSubjects()],
    [/^\/subject\/([\w-]+)$/, (m) => vSubject(m[1])],
    [/^\/unit\/([\w-]+)\/([\w-]+)$/, (m) => vUnit(m[1], m[2])],
    [/^\/bank\/([\w-]+)\/?([\w-]*)$/, (m) => vBank(m[1], m[2])],
    [/^\/bank$/, () => vSubjects()],
    [/^\/challenge\/([\w-]+)\/?([\w-]*)$/, (m) => vChallenge(m[1], m[2])],
    [/^\/drills\/([\w-]+)\/?([\w-]*)$/, (m) => vDrills(m[1], m[2])],
    [/^\/books$/, () => vBooks()],
    [/^\/book\/([\w-]+)\/?([\w-]*)$/, (m) => vBook(m[1], m[2])],
    [/^\/tmua$/, () => vTmua()],
    [/^\/tmua\/(g|m)\/([\w.-]+)$/, (m) => vTmua([m[1], m[2]])],
    [/^\/step$/, () => vStep()],
    [/^\/step\/([\w-]+)$/, (m) => vStep(m[1])],
    [/^\/interview$/, () => vInterview()],
    [/^\/interview\/([\w-]+)$/, (m) => vInterview(m[1])],
    [/^\/papers\/?([\w-]*)$/, (m) => vPapers(m[1])],
    [/^\/docs(?:\?\S*)?$/, () => vDocs()],
    [/^\/about$/, () => vAbout()],
    [/^\/search\/(.+)$/, (m) => vSearch(decodeURIComponent(m[1]))],
  ];
  let PROBED = false;
  async function route() {
    if (!PROBED) {
      await probeMirror(); PROBED = true;
      try { await data('manifest'); } catch (e) { return noData(); }
      if (MIRROR) {
        const b = $('.brand');
        if (b) b.insertAdjacentHTML('beforeend', ' <span class="badge-off">离线镜像</span>');
      }
    }
    const h = (location.hash || '#/').replace(/^#/, '') || '/';
    for (const re of routes) {
      const m = h.match(re[0]);
      if (m) { try { return await re[1](m); } catch (e) { console.error(e); return failbox(e); } }
    }
    return vOverview();
  }
  $('#q').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.value.trim()) location.hash = '#/search/' + encodeURIComponent(e.target.value.trim());
  });
  window.addEventListener('hashchange', route);
  route();
})();
