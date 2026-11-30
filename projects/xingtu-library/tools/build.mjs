/**
 * 星图资料库 · 数据集构建器
 * ------------------------------------------------------------------
 * 把抓取到的星图（Xingtu Starmap）原始文件规范化成本项目直接读取的数据层，
 * 并把题图与宝典单元页落地到本地，产出完全离线可用的资料库。
 *
 * 用法：
 *   node tools/build.mjs [rawDir] [--no-media]
 *   默认 rawDir = <repo>/.scrape/xt/raw；--no-media 只出数据、不复制图片与宝典页
 *
 * 原始文件是 `window.XXX = ...`（含 String.raw 模板），不是 JSON，
 * 所以在 Node 里用 new Function 求值后再序列化。
 *
 * 明确排除的教务内容：班级 / 学生档案 / 督学 / 排课 / 作业批改队列 /
 * 排行榜 / 学习进度 / AI 阅卷额度 / 会员与支付。只保留资料本体。
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const HERE = path.dirname(url.fileURLToPath(import.meta.url));
const PROJ = path.resolve(HERE, '..');
const ai0 = process.argv.indexOf('--out');
const positional = process.argv.slice(2).filter((a, i) => !a.startsWith('--') && i + 1 !== ai0);
const RAW = path.resolve(positional[0] || path.join(PROJ, '../../.scrape/xt/raw'));
const XT = path.resolve(RAW, '..');
/**
 * 默认产出「部署版」：只含文本内容（讲义 / 题库 / 答案 / 出题器源码 / 数据），
 * 题图、宝典页面、PDF 一律指向源站直链（assets.aleveltoolbox.com 匿名可访问）。
 * 加 --media 产出「离线镜像版」：把图与宝典页一起落地，断网也能用。
 */
const MEDIA = process.argv.includes('--media');
const ai = process.argv.indexOf('--out');
const OUT = path.resolve(ai > -1 ? process.argv[ai + 1] : PROJ);   // 产物根：默认就地，离线版可指到仓库外
const D = (...p) => path.join(OUT, ...p);
const DATA = D('data');

const log = (...a) => console.log('[build]', ...a);
const ensure = (d) => fs.mkdirSync(d, { recursive: true });
const copy = (s, d) => { if (!fs.existsSync(s)) return false; ensure(path.dirname(d)); fs.copyFileSync(s, d); return true; };
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const exists = (f) => fs.existsSync(f) && fs.statSync(f).size > 0;

/**
 * 数据层写成可被 <script> 加载的 JS（不是 .json）：file:// 双击也能读，
 * 不需要 HTTP 服务与 CORS，符合 projects/ 下独立小应用的习惯。
 */
function writeData(key, obj) {
  const f = path.join(DATA, key + '.js');
  ensure(path.dirname(f));
  fs.writeFileSync(f, `window.XTL=window.XTL||{};XTL[${JSON.stringify(key)}]=${JSON.stringify(obj)};\n`);
}

const STUB_DOC = {
  addEventListener() {},
  createElement: () => ({ style: {}, appendChild() {}, setAttribute() {}, classList: { add() {} } }),
};
/** 执行抓取到的浏览器脚本，返回它写入的 window */
function evalFile(file) {
  const src = fs.readFileSync(file, 'utf8');
  const win = {};
  new Function('window', 'document', 'String', 'Math', 'JSON', 'Object', 'Array', 'RegExp', 'Number', 'Boolean', 'navigator', 'location', src)(
    win, STUB_DOC, String, Math, JSON, Object, Array, RegExp, Number, Boolean,
    { userAgent: 'node' }, { search: '', href: 'https://localhost/app.html' });
  return win;
}
/** 取第一个满足条件的全局值（题库有 FULL_BANK / P1_FULL_BANK 两种历史命名） */
function firstGlobal(win, pred) {
  for (const k of Object.keys(win)) if (pred(win[k], k)) return win[k];
  return null;
}
const sum = (xs) => xs.reduce((a, x) => a + x, 0);
const board = (id) => (id.startsWith('EDX') ? 'Edexcel IAL' : 'Cambridge');
const group = (id) => {
  const c = id.split('-')[1] || '';
  if (c === '0580' || c === '0606') return 'IGCSE';
  if (c.startsWith('FP')) return 'Further Pure';
  if (c.startsWith('P')) return 'Pure';
  if (c === 'M1' || c === 'M2' || c === 'M3' || c === 'FM') return 'Mechanics';
  if (c === 'S1' || c === 'S2' || c === 'S3' || c === 'FS') return 'Statistics';
  if (c === 'D1') return 'Decision';
  return 'Other';
};
/**
 * 题图保留源站绝对直链（匿名可访问）。
 * 前端按「本地图是否存在」决定用 q/<tail> 还是直链，所以同一份数据既能上线也能离线。
 */
const localFig = (u) => u;

const BOOK_LABEL = {
  'EDX-P1': 'Edexcel IAL 纯数 1 · WMA11', 'EDX-P2': 'Edexcel IAL 纯数 2 · WMA12',
  'EDX-P3': 'Edexcel IAL 纯数 3 · WMA13', 'EDX-P4': 'Edexcel IAL 纯数 4 · WMA14',
  'EDX-FP1': 'Edexcel IAL 进阶纯数 1 · WFM01', 'EDX-FP2': 'Edexcel IAL 进阶纯数 2 · WFM02',
  'EDX-FP3': 'Edexcel IAL 进阶纯数 3 · WFM03', 'EDX-M1': 'Edexcel IAL 力学 1 · WME01',
  'EDX-M2': 'Edexcel IAL 力学 2 · WME02', 'EDX-M3': 'Edexcel IAL 力学 3 · WME03',
  'EDX-S1': 'Edexcel IAL 统计 1 · WST01', 'EDX-S2': 'Edexcel IAL 统计 2 · WST02',
  'EDX-S3': 'Edexcel IAL 统计 3 · WST03', 'EDX-D1': 'Edexcel IAL 决策数学 1 · WDM11',
  'CIE-0580': 'Cambridge IGCSE 数学 0580 (Extended)', 'CIE-0606': 'Cambridge IGCSE 附加数学 0606',
  'CIE-P1': 'Cambridge A-Level 9709 纯数 1', 'CIE-P3': 'Cambridge A-Level 9709 纯数 3',
  'CIE-FP1': 'Cambridge 高数 9231 进阶纯数 1', 'CIE-FP2': 'Cambridge 高数 9231 进阶纯数 2',
  'CIE-M1': 'Cambridge A-Level 9709 力学 · Paper 4', 'CIE-FM': 'Cambridge 高数 9231 进阶力学',
  'CIE-S1': 'Cambridge A-Level 9709 概率统计 1 · Paper 5', 'CIE-FS': 'Cambridge 高数 9231 进阶统计',
};

// ============================================================ 1. 科目目录
const CATALOG = evalFile(path.join(XT, 'js/catalog.js')).CATALOG;
const BOOK_IDS = CATALOG.flatMap((b) => b.groups.flatMap((g) => g.books.map((x) => x.id)));
log('目录科目:', BOOK_IDS.length);
ensure(DATA);

// ============================================================ 2. 逐科：讲义 / 题库 / 挑战题 / 出题器
const books = [];
const allSessions = [];

for (const bid of BOOK_IDS) {
  const starF = path.join(RAW, 'star', bid.toLowerCase() + '.js');
  if (!exists(starF)) { log('无地图配置，跳过', bid); continue; }
  const BOOK = evalFile(starF).BOOK;

  /* 2a. 单元讲义 */
  const handouts = [];
  for (const u of BOOK.units || []) {
    const f = path.join(RAW, 'units', bid, u.id + '.js');
    if (!exists(f)) continue;
    const U = evalFile(f).UNITS || {};
    const doc = U[u.id] || Object.values(U)[0];
    if (!doc) continue;
    const key = `handouts/${bid}/${u.id}`;
    writeData(key, doc);
    const districts = doc.districts || [];
    handouts.push({
      id: u.id, no: u.no, zh: u.zh, en: u.en, n: u.n, topics: u.topics || [], key,
      districts: districts.length,
      methods: sum(districts.map((d) => (d.methods || []).length)),
      sections: sum(districts.map((d) => sum((d.methods || []).map((x) => (x.sections || []).length)))),
      drills: sum(districts.map((d) => sum((d.methods || []).map((x) => ((x.drill && x.drill.items) || []).length)))),
    });
  }

  /* 2b. 真题库（含官方评分点） */
  let bankStat = { q: 0, s: 0, ms: 0 };
  const bankF = path.join(RAW, 'banks', bid + '.js');
  if (exists(bankF)) {
    let d = firstGlobal(evalFile(bankF), (v) => v && Array.isArray(v.questions));
    const extra = path.join(RAW, 'banks', bid + '-p2.js');
    if (d && exists(extra)) {
      const e = firstGlobal(evalFile(extra), (v) => v && Array.isArray(v.questions));
      if (e) d = { ...d, questions: d.questions.concat(e.questions || []), sessions: d.sessions.concat(e.sessions || []) };
    }
    if (d) {
      const sessions = (d.sessions || []).map((s) => ({ ...s }));
      const questions = (d.questions || []).map((q) => ({ ...q, figs: (q.figs || []).map(localFig) }));
      writeData(`books/${bid}.bank`, {
        id: bid, label: BOOK_LABEL[bid] || bid,
        totalQuestions: questions.length, totalSessions: sessions.length, sessions, questions,
      });
      bankStat = {
        q: questions.length, s: sessions.length,
        ms: questions.filter((q) => q.msPts && q.msPts.length).length,
      };
      allSessions.push(...sessions.map((s) => ({
        book: bid, board: board(bid), label: BOOK_LABEL[bid] || bid,
        id: s.id, name: s.label, full: s.full, year: s.year, season: s.season,
        variant: s.variant, marks: s.marks, q: (s.qids || []).length, pdf: s.pdf, msPdf: s.msPdf,
      })));
    }
  }

  /* 2c. 挑战题 */
  let challengeCount = 0;
  const chalF = path.join(RAW, 'challenge', bid + '.js');
  if (exists(chalF)) {
    const arr = firstGlobal(evalFile(chalF), (v) => Array.isArray(v) || (v && Array.isArray(v.items)));
    const list = Array.isArray(arr) ? arr : arr.items;
    if (list) {
      writeData(`books/${bid}.challenge`, list.map((q) => ({ ...q, figs: (q.figs || []).map(localFig) })));
      challengeCount = list.length;
    }
  }

  /* 2d. 基础训练出题器（可执行源码：运行时由 DLIB + 种子随机生成题目与答案） */
  const dd = path.join(RAW, 'drills', bid);
  let drillUnits = 0;
  if (fs.existsSync(dd)) {
    for (const f of fs.readdirSync(dd)) if (copy(path.join(dd, f), D('drills', bid, f))) drillUnits++;
    if (MEDIA) copy(path.join(RAW, 'drills', '_lib.js'), D('drills', '_lib.js'));
    else copy(path.join(RAW, 'drills', '_lib.js'), D('drills', '_lib.js'));
  }

  books.push({
    id: bid, board: board(bid), group: group(bid),
    label: BOOK_LABEL[bid] || BOOK.title || bid,
    code: BOOK.code, title: BOOK.title, subtitle: BOOK.subtitle,
    papers: BOOK.papers || 0, questions: BOOK.questions || 0,
    unitCount: (BOOK.units || []).length,
    handoutCount: handouts.length,
    bankQuestions: bankStat.q, bankMarked: bankStat.ms, bankSessions: bankStat.s,
    challengeCount, drillUnits,
    units: BOOK.units || [], handouts,
  });
  log(`${bid}: 讲义 ${handouts.length} · 真题 ${bankStat.q}(${bankStat.ms} 带评分点) · 挑战 ${challengeCount} · 出题器 ${drillUnits}`);
}

// ============================================================ 3. 电子宝典（27 套）
const manifest = exists(path.join(XT, 'books_manifest.json')) ? readJson(path.join(XT, 'books_manifest.json')) : {};
/**
 * 宝典单元页里的插图：raw/books/_assets/<科>/<hash>/<文件> 落地到 books/_assets/…，
 * 页面内直链改写成相对路径；PDF 仍保留直链（由 tools/mirror-pdfs.py 可选镜像）。
 */
const bookAssetRoot = path.join(RAW, 'books', '_assets');
const rewriteBookHtml = (html) => html
  .replace(/https:\/\/assets\.aleveltoolbox\.com\/xingtu\/books\/_katex\/[\d.]+\//g, '../../vendor/katex/')
  .replace(/https:\/\/assets\.aleveltoolbox\.com\/xingtu\/books\/([^\s"'<>)]+?\.(?:png|jpe?g|webp|svg))/g,
    (m, tail) => '../_assets/' + tail);
const bookSets = Object.entries(manifest).map(([bid, b]) => {
  const units = (b.units || []).map((u) => {
    const abs = path.join(RAW, 'books', bid, 'html', u.id + '.html');
    const remote = u.html || null;
    let rel = null;
    if (MEDIA && exists(abs)) {
      rel = `books/${bid}/${u.id}.html`;
      ensure(D('books', bid));
      fs.writeFileSync(D(rel), rewriteBookHtml(fs.readFileSync(abs, 'utf8')));
    }
    return { id: u.id, zh: u.zh, en: u.en, html: rel, htmlUrl: remote, pdf: u.pdf || null };
  });
  return {
    id: bid, title: b.title, subtitle: b.subtitle, units,
    allPdf: (b.all && b.all.pdf) || b.all_pdf || null,
    allSize: (b.all && b.all.size) || null,
    updated: (b.all && b.all.updated) || null,
  };
});
writeData('booksets', bookSets);
log('宝典:', bookSets.length, '套');

// ============================================================ 4. TMUA（专项题 + 模考）
/** 源站相对引用（static/fig|figs|sketch/…）统一改写为站内 q/ 路径 */
const STATIC_MAP = [['static/fig/', 'q/tmua/fig/'], ['static/figs/', 'q/interview/figs/'], ['static/sketch/', 'q/interview/sketch/']];
const localizeRefs = (v) => {
  if (typeof v === 'string') {
    let s = v;
    for (const [a, b] of STATIC_MAP) s = s.split(a).join(b);
    return s;
  }
  if (Array.isArray(v)) return v.map(localizeRefs);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, localizeRefs(x)]));
  return v;
};
/** 数据保持与源站一致的相对路径（static/…），改写交给前端按镜像状态完成 */
const deStatic = (v) => v;
const tmuaMeta = exists(path.join(XT, 'meta_tmua.json')) ? readJson(path.join(XT, 'meta_tmua.json')) : { galaxies: [], mocks: [], tiers: {} };
const tmuaItems = Object.keys(tmuaMeta.tiers || {}).sort().flatMap((id) => {
  const f = path.join(RAW, 'tmua/items', id + '.json');
  if (!exists(f)) return [];
  const it = readJson(f);
  const af = path.join(RAW, 'tmua/answers', id + '.json');
  const a = exists(af) ? readJson(af) : {};
  return [deStatic({ ...it, answer: a.answer || it.answer || null, solution: a.solution || null, why: a.why || null })];
});
const tmuaMocks = (tmuaMeta.mocks || []).map((m) => {
  const f = path.join(RAW, 'tmua/mocks', m.id + '.json');
  const doc = exists(f) ? readJson(f) : null;
  if (doc) {
    for (const p of doc.papers || []) {
      for (const it of p.items || []) {
        const af = path.join(RAW, 'tmua/answers', it.id + '.json');
        const a = exists(af) ? readJson(af) : {};
        it.answer = a.answer || null; it.solution = a.solution || null; it.why = a.why || null;
      }
    }
  }
  return deStatic({ ...m, doc });
});
writeData('tmua', { meta: tmuaMeta, items: tmuaItems, mocks: tmuaMocks });
log('TMUA:', tmuaItems.length, '专项题 ·', tmuaItems.filter((x) => x.answer).length, '带答案 ·', tmuaMocks.length, '套模考');

// ============================================================ 5. STEP（专题星岛）
const stepSrc = path.join(RAW, 'step/units');
const stepIslands = fs.existsSync(stepSrc)
  ? fs.readdirSync(stepSrc).filter((f) => f.endsWith('.json')).map((f) => readJson(path.join(stepSrc, f)))
  : [];
const LAYERS = ['basic', 'advanced', 'regular', 'hard', 'gaps', 'beyond'];
/** 一层里可能同时挂着 techniques 与若干题目集合：examples/practice/items/mandatory/optional/demos/papers… */
const COLLECTIONS = ['examples', 'practice', 'items', 'mandatory', 'optional', 'demos', 'papers',
  'basic_new', 'advanced_new', 'hard_not_used'];
const isQuestion = (v) => !!v && typeof v === 'object' && !Array.isArray(v) &&
  (v.question_tex || v.q || v.stem || (v.title && (v.tex || v.note || v.answer)));
const countLayer = (v) => {
  if (!v) return 0;
  if (Array.isArray(v)) return v.filter(isQuestion).length;
  return sum(COLLECTIONS.map((k) => (Array.isArray(v[k]) ? v[k].filter(isQuestion).length : 0)));
};
const stepQuestions = (d) => sum(LAYERS.map((k) => countLayer(d[k])));
for (const d of stepIslands) writeData('step/' + d.island_id, d);
copy(path.join(XT, 'step_index.html'), D('data/step/_islands_source.html'));
writeData('step', stepIslands.map((d) => ({
  id: d.island_id, name: d.name, subtitle: d.subtitle, kind: d.kind,
  from_baodian: d.from_baodian, lineage: d.lineage, total: stepQuestions(d),
  counts: Object.fromEntries(LAYERS.map((k) => [k, countLayer(d[k])])),
  techniques: sum(LAYERS.map((k) => (((d[k] || {}).techniques) || []).length)),
})));
log('STEP 星岛:', stepIslands.length, '· 题目:', sum(stepIslands.map(stepQuestions)));

// ============================================================ 6. 牛剑数学面试
const intSrc = path.join(RAW, 'interview');
const intItems = path.join(intSrc, 'items');
/** 面试配图保留源站相对路径，前端按镜像是否存在决定本地或直链 */
const intFig = (u) => u;
/** 逐题详情（题干 / 选项 / 分步 / 提示 / 解析）来自 /api/item/<id> + /reveal + /hint */
const enrich = (it) => {
  const f = path.join(intItems, it.id + '.json');
  if (!exists(f)) return { ...it, _indexOnly: true };
  const d = readJson(f);
  const raw = d.item || {};
  return {
    ...it,
    statement_tex: raw.statement_tex || it.statement_tex,
    interaction: raw.interaction || it.interaction,
    answer_mode: raw.answer_mode,
    mcq: raw.mcq || null, fills: raw.fills || null, steps: raw.steps || null,
    construct: raw.construct || null, find_all: raw.find_all || null,
    yesno: raw.yesno || null, param_table: raw.param_table || null,
    simulator: raw.simulator || null,
    figures: (raw.figures || []).map((g) => (typeof g === 'string' ? intFig(g) : g)),
    image: intFig(raw.image || null),
    hints: d.hints || [], solution_zh: d.solution || null, explanation_zh: d.explanation || null,
    reveal_extra: d.reveal_extra || {},
  };
};
const galaxies = fs.existsSync(intSrc)
  ? fs.readdirSync(intSrc).filter((f) => f.startsWith('galaxy_')).map((f) => {
      const g = readJson(path.join(intSrc, f));
      g.core = (g.core || []).map(enrich);
      g.clusters = (g.clusters || []).map((c) => ({ ...c, items: (c.items || []).map(enrich) }));
      return g;
    })
  : [];
for (const g of galaxies) writeData('interview/' + g.id, g);
const gOverview = exists(path.join(XT, 'int_galaxies.json')) ? readJson(path.join(XT, 'int_galaxies.json'))
  : galaxies.map((g) => ({ id: g.id, name: g.name, subtitle: g.subtitle, color: g.color, total: g.total }));
writeData('interview', {
  galaxies: gOverview,
  detail: galaxies.map((g) => ({
    id: g.id, name: g.name, subtitle: g.subtitle, color: g.color, total: g.total,
    core: (g.core || []).length, clusters: (g.clusters || []).length,
    examples: sum((g.core || []).map((c) => (c.examples || []).length))
      + sum((g.clusters || []).map((c) => sum((c.items || []).map((i) => (i.examples || []).length)))),
    solved: sum((g.core || []).map((c) => 1))
      + sum((g.clusters || []).map((c) => sum((c.items || []).map((i) => (i.solution_zh || i.statement_tex ? 1 : 0))))),
  })),
});
log('面试:', galaxies.length, '星系 ·', sum(gOverview.map((g) => g.total || 0)), '题');

// ============================================================ 7. 真题卷 PDF 目录
writeData('papers', allSessions);
log('真题卷:', allSessions.length);

// ============================================================ 8. 题图与宝典插图落地
let figCount = 0;
if (MEDIA && fs.existsSync(path.join(RAW, 'figs'))) {
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(d, e.name), rel ? rel + '/' + e.name : e.name);
      else if (copy(path.join(d, e.name), D('q', rel, e.name))) figCount++;
    }
  };
  walk(path.join(RAW, 'figs'), '');
  log('题图:', figCount);
}
let interviewFigCount = 0;
let tmuaFigCount = 0;
let bookAssetCount = 0;
if (MEDIA && fs.existsSync(bookAssetRoot)) {
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(d, e.name), rel ? rel + '/' + e.name : e.name);
      else if (copy(path.join(d, e.name), D('books', '_assets', rel, e.name))) bookAssetCount++;
    }
  };
  walk(bookAssetRoot, '');
  log('宝典插图:', bookAssetCount);
}

/**
 * 按产物里真实出现的引用把图落地：扫描 data/*.js 中的 q/tmua/… 与 q/interview/… 引用，
 * 从抓取目录按「末两段路径 → 文件名」匹配复制过去。这样抓取端的目录差异不会影响产物，
 * 引用与文件永远一致（verify.mjs 再独立复核一次）。
 */
if (MEDIA) {
  const roots = [path.join(RAW, 'tmua', 'figs'), path.join(RAW, 'interview', 'figs')];
  const idx = new Map();
  const collect = (base) => {
    if (!fs.existsSync(base)) return;
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) { walk(p); continue; }
        const rel = path.relative(base, p).split(path.sep);
        const bn = rel[rel.length - 1];
        if (!idx.has(bn)) idx.set(bn, p);
        if (rel.length > 1) { const t = rel.slice(-2).join('/'); if (!idx.has(t)) idx.set(t, p); }
      }
    };
    walk(base);
  };
  for (const r of roots) collect(r);
  const missing = [];
  const scan = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'platform') scan(p); continue; }
      if (!e.name.endsWith('.js')) continue;
      const s = fs.readFileSync(p, 'utf8');
      const refs = new Set(s.match(/q\/(?:tmua|interview)\/[^"'()\s]+?\.(?:png|jpe?g|webp|svg|gif)/g) || []);
      // 数据里保留的是源站相对引用（static/fig|figs|sketch/…），映射到与前端一致的本地路径
      const STATIC_LOCAL2 = [['static/fig/', 'q/tmua/fig/'], ['static/figs/', 'q/interview/figs/'], ['static/sketch/', 'q/interview/sketch/']];
      for (const [a, b] of STATIC_LOCAL2) {
        for (const m of s.match(new RegExp(a.replace('/', '/') + '[^"\'()\\s]+?\\.(?:png|jpe?g|webp|svg|gif)', 'g')) || []) {
          refs.add(b + m.slice(a.length));
        }
      }
      for (const rel of refs) {
        const dst = D(rel);
        if (fs.existsSync(dst)) continue;
        const parts = rel.split('/');
        const src = idx.get(parts.slice(-2).join('/')) || idx.get(parts[parts.length - 1]);
        if (src) { ensure(path.dirname(dst)); fs.copyFileSync(src, dst); if (rel.includes('tmua')) tmuaFigCount++; else interviewFigCount++; }
        else missing.push(rel);
      }
    }
  };
  scan(D('data'));
  log('引用驱动落地: TMUA', tmuaFigCount, '· 面试', interviewFigCount, missing.length ? ('· 未取到 ' + missing.length) : '');
  if (missing.length) fs.writeFileSync(D('data/_missing_assets.txt'), missing.join('\n'));
}

// ============================================================ 9. 平台公开知识库
const platform = {};
for (const f of ['llms.txt', 'llms-full.txt', 'ai-facts.json']) {
  if (exists(path.join(XT, f))) copy(path.join(XT, f), path.join(DATA, 'platform/' + f));
  if (exists(path.join(XT, f))) platform[f] = fs.readFileSync(path.join(XT, f), 'utf8');
}
writeData('platform', platform);

// ============================================================ 10. 总清单
const stats = {
  books: books.length,
  units: sum(books.map((b) => b.handoutCount)),
  handoutSections: sum(books.map((b) => sum(b.handouts.map((h) => h.sections || 0)))),
  handoutDrills: sum(books.map((b) => sum(b.handouts.map((h) => h.drills || 0)))),
  bankQuestions: sum(books.map((b) => b.bankQuestions)),
  bankMarked: sum(books.map((b) => b.bankMarked)),
  challengeQuestions: sum(books.map((b) => b.challengeCount)),
  drillUnits: sum(books.map((b) => b.drillUnits)),
  pastPapers: allSessions.length,
  paperPdfs: allSessions.filter((p) => p.pdf).length,
  bookSets: bookSets.length,
  bookUnitPages: sum(bookSets.map((b) => b.units.filter((u) => u.html).length)),
  bookPdfLinks: sum(bookSets.map((b) => b.units.filter((u) => u.pdf).length + (b.allPdf ? 1 : 0))),
  tmuaItems: tmuaItems.length,
  tmuaAnswered: tmuaItems.filter((x) => x.answer).length,
  tmuaMocks: tmuaMocks.length,
  stepIslands: stepIslands.length,
  stepTechniques: sum(stepIslands.map((d) => sum(LAYERS.map((k) => (((d[k] || {}).techniques) || []).length)))),
  stepExamples: sum(stepIslands.map(stepQuestions)),
  interviewGalaxies: galaxies.length,
  interviewItems: sum(gOverview.map((g) => g.total || 0)),
  interviewDetailed: sum(galaxies.map((g) => sum((g.clusters || []).map((c) => sum((c.items || []).map((i) => i.solution_zh ? 1 : 0)))) + sum((g.core || []).map((c) => (c.answer || c.solution_zh ? 1 : 0))))),
  figures: figCount,
  interviewFigures: (() => { let n = 0; const d = D('q', 'interview'); if (fs.existsSync(d)) { const w = (x) => { for (const e of fs.readdirSync(x, { withFileTypes: true })) e.isDirectory() ? w(path.join(x, e.name)) : n++; }; w(d); } return n; })(),
  tmuaFigures: (() => { let n = 0; const d = D('q', 'tmua'); if (fs.existsSync(d)) { const w = (x) => { for (const e of fs.readdirSync(x, { withFileTypes: true })) e.isDirectory() ? w(path.join(x, e.name)) : n++; }; w(d); } return n; })(),
  bookAssets: bookAssetCount,
};
const groups = [...new Set(books.map((b) => b.group))];
writeData('manifest', {
  generatedAt: new Date().toISOString(),
  source: 'https://aleveltoolbox.com/xingtu-tower/',
  excluded: ['排课 / 班级 / 学生档案 / 督学 / 作业批改队列 / 排行榜 / 学习进度 / AI 阅卷额度 / 会员与支付'],
  stats, groups, books,
});
// 两版都写出哨兵，靠取值区分：避免前端用 404 探测制造噪声请求
fs.writeFileSync(path.join(DATA, 'mirror.js'), `window.XTL_MIRROR=${MEDIA ? 1 : 0};\n`);
// 数据变了就要让浏览器换掉缓存里的旧 app.js / 旧分块
try {
  const { execFileSync } = await import('node:child_process');
  execFileSync(process.execPath, [path.join(HERE, 'version-assets.mjs'), OUT], { stdio: 'inherit' });
} catch (e) { log('版本戳注入失败:', e.message); }
log('统计:', JSON.stringify(stats));
log('输出:', OUT, MEDIA ? '（离线镜像版，含图与宝典页）' : '（部署版，重资源走源站直链）');
