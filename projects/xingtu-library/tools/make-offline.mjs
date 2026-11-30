/**
 * 离线备份打包器
 * ------------------------------------------------------------------
 * 产出一个自包含的离线文件夹：全部资料 + 全部图 + 全部链接清单。
 * 这个目录**不进 git、不进 dist、不部署**，纯做本地备份与断网使用。
 *
 * 用法：
 *   node tools/make-offline.mjs [offlineRoot] [--pdf] [--pdf-units] [--pdf-papers] [--links-only]
 *
 *   offlineRoot 默认 <仓库根>/offline/xingtu-library
 *   --pdf         额外镜像 27 套宝典的全册 PDF（约 200 MB）
 *   --pdf-units   连宝典分单元 PDF 一起下
 *   --pdf-papers  连 881 张真题卷的 QP/MS 一起下（体量大，约 600 MB+）
 *   --links-only  只重建链接清单，不复制资料
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { execFileSync } from 'node:child_process';

const HERE = path.dirname(url.fileURLToPath(import.meta.url));
const PROJ = path.resolve(HERE, '..');
const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
// 第一个非选项参数当作输出根目录（--out 之后的值除外）
const outIdx = argv.indexOf('--out');
const pos = argv.filter((a, i) => !a.startsWith('--') && i !== outIdx + 1);
const ROOT = path.resolve(pos[0] || path.join(PROJ, '../../offline/xingtu-library'));
const LINKS_ONLY = flag('--links-only');
const log = (...a) => console.log('[offline]', ...a);

if (!LINKS_ONLY) {
  log('重建 →', ROOT);
  fs.mkdirSync(ROOT, { recursive: true });
  // 只清理本脚本自己生成的部分；pdf/（mirror-pdfs 的产物）原样保留，重跑不丢已下载的 PDF
  for (const stale of ['index.html', 'README.md', 'assets', 'vendor', 'tools', 'data', 'books', 'q', 'drills', 'links', 'CONTENT.md']) {
    fs.rmSync(path.join(ROOT, stale), { recursive: true, force: true });
  }
  for (const d of ['assets', 'vendor', 'tools']) {
    fs.cpSync(path.join(PROJ, d), path.join(ROOT, d), { recursive: true });
  }
  fs.copyFileSync(path.join(PROJ, 'index.html'), path.join(ROOT, 'index.html'));
  fs.copyFileSync(path.join(PROJ, 'README.md'), path.join(ROOT, 'README.md'));
  log('构建离线版数据层与媒体（--media）');
  execFileSync(process.execPath, [path.join(PROJ, 'tools/build.mjs'), '--media', '--out', ROOT], { stdio: 'inherit' });
  // 页面标题区分部署版与离线版，避免混淆
  const idx = path.join(ROOT, 'index.html');
  let h = fs.readFileSync(idx, 'utf8');
  h = h.replace('<b>星图资料库</b>', '<b>星图资料库</b><span class="badge-off">离线镜像</span>');
  h = h.replace('<meta name="robots" content="noindex, follow">', '<meta name="robots" content="noindex, nofollow">');
  fs.writeFileSync(idx, h);
  fs.appendFileSync(path.join(ROOT, 'assets/library.css'),
    '\n.badge-off{margin-left:8px;padding:2px 8px;border-radius:999px;border:1px solid rgba(228,184,99,.4);color:var(--champagne);font-size:11px;letter-spacing:.1em}\n');
}

// ============================================================ 链接清单
if (fs.existsSync(path.join(ROOT, 'pdf'))) {
  let have = 0;
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(path.join(d, e.name)) : have++; };
  walk(path.join(ROOT, 'pdf'));
  if (have > 0) {
    // 数据刚重建过，PDF 又已在本地：自动把直链改写回本地路径，省掉「重建后忘记 --rewrite」这个坑
    log(`检测到本地 pdf/ 有 ${have} 个文件，自动改写链接`);
    execFileSync('python', [path.join(ROOT, 'tools/mirror-pdfs.py'), '--rewrite'], { stdio: 'inherit', cwd: ROOT });
  }
}
const D = (p) => path.join(ROOT, p);
const loadJson = (rel) => {
  const raw = fs.readFileSync(D(rel.endsWith('.js') ? rel : rel + '.js'), 'utf8');
  const i = raw.indexOf(']=') + 2;
  return JSON.parse(raw.slice(i).trimEnd().replace(/;$/, ''));
};
const LINKS = path.join(ROOT, 'links');
fs.mkdirSync(LINKS, { recursive: true });
const csv = (rows) => '' + rows.map((r) => r.map((c) => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`).join(',')).join('\r\n');

const man = loadJson('data/manifest.js');
const bs = loadJson('data/booksets.js');
const papers = loadJson('data/papers.js');
const tm = loadJson('data/tmua.js');
const stepList = loadJson('data/step.js');
const iv = loadJson('data/interview.js');

// 题库里引用到的全部图
const figs = new Set();
for (const b of man.books) {
  const bf = path.join(ROOT, 'data/books', b.id + '.bank.js');
  if (fs.existsSync(bf)) for (const q of loadJson('data/books/' + b.id + '.bank').questions) for (const g of q.figs || []) figs.add(g);
  const cf = path.join(ROOT, 'data/books', b.id + '.challenge.js');
  if (fs.existsSync(cf)) for (const q of loadJson('data/books/' + b.id + '.challenge')) for (const g of q.figs || []) figs.add(g);
}
// 宝典页内嵌的插图
const bookImgs = new Set();
for (const b of bs) for (const u of b.units) {
  if (u.html && fs.existsSync(D(u.html))) {
    const s = fs.readFileSync(D(u.html), 'utf8');
    for (const m of s.match(/(\.\.\/_assets\/|https?:\/\/)[^"')\s]+?\.(png|jpe?g|webp|svg|gif)/g) || []) bookImgs.add(m);
  }
}

const allUrls = {
  source: 'https://aleveltoolbox.com/xingtu-tower/',
  assets: 'https://assets.aleveltoolbox.com/xingtu/',
  pastPapers: papers.map((p) => ({ book: p.book, id: p.id, name: p.full || p.name, qp: p.pdf || null, ms: p.msPdf || null })),
  bookSets: bs.map((b) => ({
    id: b.id, allPdf: b.allPdf, allSize: b.allSize,
    units: b.units.map((u) => ({ id: u.id, zh: u.zh, html: u.htmlUrl || u.html, pdf: u.pdf })),
  })),
  figures: [...figs].sort(),
  bookIllustrations: [...bookImgs].sort(),
  handouts: man.books.map((b) => ({ id: b.id, units: b.handouts.map((h) => h.id) })),
  step: stepList.map((x) => ({ id: x.id, name: x.name, baodian: x.from_baodian || null })),
  interview: iv.galaxies.map((g) => ({ id: g.id, name: g.name, total: g.total })),
  tmua: { items: tm.items.length, mocks: tm.mocks.map((m) => ({ id: m.id, title: m.title })) },
};
fs.writeFileSync(path.join(LINKS, 'all-links.json'), JSON.stringify(allUrls, null, 1));
fs.writeFileSync(path.join(LINKS, 'papers.csv'), csv([
  ['book', 'session_id', 'paper', 'year', 'season', 'questions', 'marks', 'qp_url', 'ms_url'],
  ...papers.map((p) => [p.book, p.id, p.full || p.name, p.year, p.season, p.q, p.marks, p.pdf || '', p.msPdf || '']),
]));
fs.writeFileSync(path.join(LINKS, 'booksets.csv'), csv([
  ['book', 'unit', 'zh', 'en', 'page_local', 'page_url', 'pdf_url'],
  ...bs.flatMap((b) => b.units.map((u) => [b.id, u.id, u.zh || '', u.en || '', u.html || '', u.htmlUrl || '', u.pdf || ''])),
]));
fs.writeFileSync(path.join(LINKS, 'book-sets.csv'), csv([
  ['book', 'units', 'all_pdf_url', 'size_bytes', 'updated'],
  ...bs.map((b) => [b.id, b.units.length, b.allPdf || '', b.allSize || '', b.updated || '']),
]));
fs.writeFileSync(path.join(LINKS, 'figures.csv'), csv([['figure_url'], ...[...figs].sort().map((f) => [f])]));

// 人读的总清单
const n = (x) => (x || 0).toLocaleString('en-US');
const md = [
  '# 星图资料库 · 离线备份内容清单',
  '',
  `生成时间：${new Date().toISOString()}`,
  `源站：${allUrls.source}（题库、讲义、答案、宝典位于其后，登录可访问）`,
  `资源站：${allUrls.assets}（题图 / 宝典页 / PDF，匿名可访问）`,
  '',
  '## 已离线保存的内容（本文件夹内）',
  '',
  '| 内容 | 数量 | 位置 |',
  '|---|---:|---|',
  `| 科目 | ${man.books.length} | \`data/manifest.js\` |`,
  `| 单元讲义 | ${n(man.stats.units)} 份 / ${n(man.stats.handoutSections)} 节 | \`data/handouts/\` |`,
  `| 真题（含评分点） | ${n(man.stats.bankQuestions)} 题（${n(man.stats.bankMarked)} 带评分点） | \`data/books/*.bank.js\` |`,
  `| 挑战题 | ${n(man.stats.challengeQuestions)} | \`data/books/*.challenge.js\` |`,
  `| 出题器源码 | ${n(man.stats.drillUnits)} 个单元 | \`drills/\` |`,
  `| 宝典单元页 | ${n(man.stats.bookUnitPages)} | \`books/\` |`,
  `| 题图 | ${n(man.stats.figures)} | \`q/\` |`,
  `| 面试配图 / TMUA 示意图 / 宝典插图 | ${n(man.stats.interviewFigures)} / ${n(man.stats.tmuaFigures)} / ${n(man.stats.bookAssets)} | \`q/\`、\`books/_assets/\` |`,
  `| STEP 星岛 | ${man.stats.stepIslands} 岛 / ${man.stats.stepTechniques} 方法 / ${n(man.stats.stepExamples)} 题 | \`data/step/\` |`,
  `| 牛剑面试题 | ${n(man.stats.interviewItems)}（${n(man.stats.interviewDetailed)} 带正文与解析） | \`data/interview/\` |`,
  `| TMUA 专项题 / 模考 | ${man.stats.tmuaItems}（全部带答案与详解）/ ${man.stats.tmuaMocks} 套 | \`data/tmua.js\` |`,
  `| 平台公开文档 | llms.txt / llms-full.txt / ai-facts.json | \`data/platform/\` |`,
  '',
  '## 全部外部链接（未下载的以链接保存）',
  '',
  '| 清单 | 条数 | 文件 |',
  '|---|---:|---|',
  `| 真题卷 QP / MS 直链 | ${n(papers.length)} 张（${n(allUrls.pastPapers.filter((p) => p.qp).length)} 有 QP，${n(allUrls.pastPapers.filter((p) => p.ms).length)} 有 MS） | \`links/papers.csv\` |`,
  `| 宝典全册 PDF | ${n(bs.filter((b) => b.allPdf).length)} 套 | \`links/book-sets.csv\` |`,
  `| 宝典分单元 PDF | ${n(bs.reduce((a, b) => a + b.units.filter((u) => u.pdf).length, 0))} 个 | \`links/booksets.csv\` |`,
  `| 宝典单元页直链（部署版使用） | ${n(bs.reduce((a, b) => a + b.units.filter((u) => u.htmlUrl).length, 0))} 个 | \`links/booksets.csv\` |`,
  `| 题图直链 | ${n(allUrls.figures.length)} 个 | \`links/figures.csv\` |`,
  `| 宝典插图直链 | ${n(allUrls.bookIllustrations.length)} 个 | \`links/all-links.json\` |`,
  '',
  '## 怎么用',
  '',
  '- 直接双击本目录的 `index.html` 即可离线浏览（数据层是 `<script>` 可加载的 JS，无需服务器）。',
  '- 想连 PDF 一起离线：`python tools/mirror-pdfs.py --units --papers`（在本目录内执行），再按需 `--rewrite`。',
  '- 部署版（仓库里的 `projects/xingtu-library/`）不含 `q/` 与 `books/`，这些资源走上面的直链，因此推送服务器时不需要上传本目录。',
  '',
];
fs.writeFileSync(path.join(ROOT, 'CONTENT.md'), md.join('\n'));
log('链接清单 →', LINKS);
log('内容清单 →', path.join(ROOT, 'CONTENT.md'));

const size = (() => { let t = 0; const w = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? w(p) : t += fs.statSync(p).size; } }; w(ROOT); return t; })();
log('离线包大小:', (size / 1048576).toFixed(1), 'MB');
log('完成 →', ROOT);
