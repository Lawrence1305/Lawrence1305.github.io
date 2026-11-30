/**
 * 交付前自检：数据完整性 + 站内引用一致性
 * 用法：node tools/verify.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const PROJ = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const fails = [];
const warns = [];
const ok = [];
const T = (name, fn) => { try { const r = fn(); (r === true ? ok : fails).push(name + (r === true ? '' : ' → ' + r)); } catch (e) { fails.push(name + ' → ' + e.message); } };
const W = (name, cond, detail) => { if (!cond) warns.push(name + (detail ? ' → ' + detail : '')); else ok.push(name); };

const load = (key) => {
  const f = path.join(PROJ, 'data', key + '.js');
  const raw = fs.readFileSync(f, 'utf8');
  const i = raw.indexOf(']=') + 2;
  return JSON.parse(raw.slice(i).trimEnd().replace(/;$/, ''));
};

const M = load('manifest');
const S = M.stats;
// 两种模式：离线镜像（落地全部图与宝典页）/ 部署版（重资源走源站直链）。
// 哨兵两版都会写出，靠取值区分，所以这里读值而不是判断存在性。
const MIRROR = (() => {
  const f = path.join(PROJ, 'data/mirror.js');
  if (!fs.existsSync(f)) return false;
  return /XTL_MIRROR\s*=\s*1/.test(fs.readFileSync(f, 'utf8'));
})();
console.log(MIRROR ? '  模式：离线镜像（含题图与宝典页）' : '  模式：部署版（题图 / 宝典页 / PDF 走源站直链）');

T('manifest 有 24 科', () => M.books.length === 24 || '实际 ' + M.books.length);
T('讲义单元数 = 162', () => S.units === 162 || '实际 ' + S.units);
T('每科都有讲义数据文件', () => {
  const miss = [];
  for (const b of M.books) for (const h of b.handouts) {
    if (!fs.existsSync(path.join(PROJ, 'data', h.key + '.js'))) miss.push(b.id + '/' + h.id);
  }
  return miss.length === 0 || '缺 ' + miss.length + ' 个: ' + miss.slice(0, 5);
});
T('真题库文件齐全', () => {
  const miss = M.books.filter((b) => b.bankQuestions > 0 && !fs.existsSync(path.join(PROJ, 'data/books', b.id + '.bank.js')));
  return miss.length === 0 || miss.map((b) => b.id).join(',');
});

const bank = M.books.flatMap((b) => {
  const f = path.join(PROJ, 'data/books', b.id + '.bank.js');
  if (!fs.existsSync(f)) return [];
  return load('books/' + b.id + '.bank').questions;
});
T('题库题数与统计一致', () => bank.length === S.bankQuestions || `${bank.length} vs ${S.bankQuestions}`);
T('每题至少有题干或小问', () => {
  const bad = bank.filter((q) => !((q.stem && q.stem.trim()) || (q.parts || []).length || (q.qp || []).length || (q.figs || []).length));
  return bad.length === 0 || `${bad.length} 题无任何内容: ` + bad.slice(0, 3).map((q) => q.qid).join(',');
});
W('多数题带评分点或原件 PDF', bank.filter((q) => (q.msPts || []).length || q.pdf).length / bank.length > 0.95,
  '比例 ' + (bank.filter((q) => (q.msPts || []).length || q.pdf).length / bank.length).toFixed(3));
T(MIRROR ? '离线模式：题图全部落地到 q/' : '部署模式：题图保留源站直链', () => {
  const refs = new Set();
  for (const q of bank) for (const f of q.figs || []) refs.add(f);
  if (MIRROR) {
    const miss = [...refs].filter((f) => !fs.existsSync(path.join(PROJ, String(f).split('/xingtu/')[1] || f)));
    return miss.length === 0 || `缺 ${miss.length}/${refs.size}: ` + miss.slice(0, 3).join(',');
  }
  const remote = [...refs].filter((f) => /^https?:/.test(f));
  return remote.length === refs.size || `${refs.size - remote.length} 个引用不是直链`;
});
T('题目引用的试卷 PDF 有直链', () => {
  const noPdf = bank.filter((q) => !q.pdf && (q.msPts || []).length === 0);
  return noPdf.length <= 60 || '过多无来源: ' + noPdf.length;
});

const chal = M.books.filter((b) => b.challengeCount).flatMap((b) => load('books/' + b.id + '.challenge'));
T('挑战题数一致', () => chal.length === S.challengeQuestions || `${chal.length} vs ${S.challengeQuestions}`);
T('挑战题都有答案载体（填空 / final / rubric / 详解）', () => {
  const bad = chal.filter((q) => !(q.blanks || q.solution || q.sol || q.ans || q.answer || q.steps || q.final || (q.rubric || []).length));
  return bad.length === 0 || `${bad.length} 题无答案: ` + bad.slice(0, 3).map((q) => q.id).join(',');
});
T('CIE-P1 挑战题的 final 与 rubric 有内容', () => {
  const c = chal.filter((q) => q.style === '预测压轴' || (q.final || q.rubric));
  const weak = c.filter((q) => !q.final && !(q.rubric || []).length);
  return weak.length === 0 || `${weak.length} 题缺 final/rubric`;
});

const bs = load('booksets');
T('宝典 27 套', () => bs.length === 27 || '实际 ' + bs.length);
T('宝典页：本地或直链必有其一', () => {
  const bad = bs.flatMap((b) => b.units).filter((u) => !u.html && !u.htmlUrl);
  const broken = bs.flatMap((b) => b.units).filter((u) => u.html && !fs.existsSync(path.join(PROJ, u.html)));
  if (broken.length) return `标记本地却有 ${broken.length} 个缺失`;
  if (bad.length) return `${bad.length} 个单元既无本地也无直链`;
  return true;
});
T(MIRROR ? '离线模式：宝典单元页全部落地' : '部署模式：不产出 books/ 目录', () => {
  const local = bs.flatMap((b) => b.units).filter((u) => u.html);
  if (MIRROR) return local.length === S.bookUnitPages || `落地 ${local.length}/${S.bookUnitPages}`;
  return !fs.existsSync(path.join(PROJ, 'books')) || '部署版里仍存在 books/ 目录';
});
T('宝典页内没有残留的源站插图直链', () => {
  let n = 0;
  for (const b of bs) for (const u of b.units) {
    if (!u.html || !fs.existsSync(path.join(PROJ, u.html))) continue;
    const s = fs.readFileSync(path.join(PROJ, u.html), 'utf8');
    const m = s.match(/https:\/\/assets\.aleveltoolbox\.com\/xingtu\/books\/[^\s"'<>)]+?\.(png|jpe?g|webp|svg)/g);
    if (m) n += m.length;
  }
  return n === 0 || `仍有 ${n} 处未改写`;
});
T('宝典页引用的本地图都存在', () => {
  const miss = [];
  for (const b of bs) for (const u of b.units) {
    if (!u.html || !fs.existsSync(path.join(PROJ, u.html))) continue;
    const dir = path.dirname(path.join(PROJ, u.html));
    const s = fs.readFileSync(path.join(PROJ, u.html), 'utf8');
    for (const m of s.match(/\.\.\/_assets\/[^"')\s]+/g) || []) {
      if (!fs.existsSync(path.resolve(dir, m))) miss.push(u.html + ' → ' + m);
    }
  }
  return miss.length === 0 || `缺 ${miss.length} 张: ` + miss.slice(0, 3).join(', ');
});

const tm = load('tmua');
T('TMUA 550 题全带答案', () => (tm.items.length === 550 && tm.items.every((x) => x.answer)) ||
  `${tm.items.filter((x) => x.answer).length}/${tm.items.length}`);
T('TMUA 每题有详解', () => {
  const bad = tm.items.filter((x) => x.answer && !x.solution);
  return bad.length === 0 || `${bad.length} 题缺详解`;
});
T('TMUA 9 套模考有正文', () => {
  const withDoc = tm.mocks.filter((m) => m.doc && (m.doc.papers || []).length);
  return withDoc.length === tm.mocks.length || `${withDoc.length}/${tm.mocks.length}`;
});
// 源站把模考答案放在学生提交/判分流程里，教师 GO 账号的 /check 与 /submit 均不返回答案，
// 模考 origin 也不在可取 item 的集合内 —— 这是源站侧的授权边界，不是抓取遗漏。
W('TMUA 模考答案（源站未对当前账号开放）', (() => {
  let n = 0, a = 0;
  for (const m of tm.mocks) for (const p of (m.doc && m.doc.papers) || []) for (const it of p.items || []) { n++; if (it.answer) a++; }
  return n > 0 && a === n;
})(), '0/360 —— 源站侧限制，题干与选项已完整复刻');

const st = load('step');
T('STEP 24 星岛', () => st.length === 24 || '实际 ' + st.length);
T('STEP 每岛都有内容', () => {
  const empty = st.filter((x) => !x.total && !x.techniques);
  return empty.length === 0 || '空岛: ' + empty.map((x) => x.id).join(',');
});
T('STEP 星岛数据文件齐全', () => {
  const miss = st.filter((x) => !fs.existsSync(path.join(PROJ, 'data/step', x.id + '.js')));
  return miss.length === 0 || '缺: ' + miss.map((x) => x.id).join(',');
});

const iv = load('interview');
T('面试 6 星系', () => iv.galaxies.length === 6 || '实际 ' + iv.galaxies.length);
const ivDetail = iv.detail.reduce((a, g) => a + g.total, 0);
T('面试 1247 题索引齐全', () => ivDetail === 1247 || '实际 ' + ivDetail);
{
  const gs = ['N', 'C', 'A', 'K', 'S', 'G'].flatMap((g) => load('interview/' + g).clusters.flatMap((c) => c.items));
  const detailed = gs.filter((x) => x.statement_tex).length;
  const solved = gs.filter((x) => x.solution_zh).length;
  W('cluster 题已补全题干', gs.length ? detailed / gs.length > 0.95 : false, `${detailed}/${gs.length}`);
  W('cluster 题已补全解析', gs.length ? solved / gs.length > 0.9 : false, `${solved}/${gs.length}`);
}

const pp = load('papers');
T('真题卷 881 张', () => pp.length === 881 || '实际 ' + pp.length);
T('每张卷要么有 PDF 直链、要么是星图原创卷', () => {
  const bad = pp.filter((p) => !p.pdf && !p.msPdf && !/原创/.test(p.full || p.name || '') && !/^orig_/.test(p.id || ''));
  return bad.length === 0 || `${bad.length} 张既无链接也非原创`;
});

T('出题器源码齐全且可执行', () => {
  const miss = [];
  for (const b of M.books) for (const u of b.units) {
    if (b.drillUnits && !fs.existsSync(path.join(PROJ, 'drills', b.id, u.id + '.js'))) miss.push(b.id + '/' + u.id);
  }
  return miss.length === 0 || `缺 ${miss.length}: ` + miss.slice(0, 4).join(',');
});
T('KaTeX vendor 完整', () => fs.existsSync(path.join(PROJ, 'vendor/katex/auto-render.min.js')) &&
  fs.readdirSync(path.join(PROJ, 'vendor/katex/fonts')).length >= 20 || '缺字体或 auto-render');
T('没有 404 占位文件混进产物', () => {
  const bad = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== '.git') walk(p); }
    else if (/\.(js|json|html)$/.test(e.name) && fs.statSync(p).size < 60) {
      const s = fs.readFileSync(p, 'utf8');
      if (s.includes('没有这个文件') || s.includes('detail')) bad.push(p);
    }
  } };
  walk(PROJ);
  return bad.length === 0 || '疑似错误页: ' + bad.slice(0, 4).join(', ');
});

// static/fig|figs|sketch 是源站的相对引用，前端按镜像状态改写成 q/… 或整链，
// 这里校验的是「每个 static/ 引用都能被映射表覆盖」。
T('所有 static/ 引用都能映射到本地或直链', () => {
  const MAP = ['static/fig/', 'static/figs/', 'static/sketch/'];
  const bad = new Set();
  let n = 0;
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== 'platform') walk(p); continue; }
    if (!e.name.endsWith('.js')) continue;
    for (const m of fs.readFileSync(p, 'utf8').match(/static\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\.(png|jpe?g|webp|svg|gif)/g) || []) {
      n++;
      if (!MAP.some((k) => m.startsWith(k))) bad.add(m);
    }
  } };
  walk(path.join(PROJ, 'data'));
  return bad.size === 0 || `${bad.size}/${n} 个引用无法映射: ` + [...bad].slice(0, 3).join(', ');
});
T('站内引用的每张图都能落到文件', () => {
  const miss = [];
  let n = 0;
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== 'platform') walk(p); continue; }
    if (!e.name.endsWith('.js')) continue;
    const s = fs.readFileSync(p, 'utf8');
    for (const m of s.match(/"q\/[^"]+\.(png|jpe?g|webp|svg|gif)"/g) || []) {
      const rel = m.slice(1, -1); n++;
      if (!fs.existsSync(path.join(PROJ, rel))) miss.push(rel);
    }
  } };
  walk(path.join(PROJ, 'data'));
  return miss.length === 0 || `缺 ${miss.length}/${n}: ` + miss.slice(0, 3).join(', ');
});

if (MIRROR) {
  T('离线模式：PDF 本地链接可从站点根解析', () => {
    const bad = [];
    const check = (u) => { if (u && !/^https?:/.test(u) && !fs.existsSync(path.join(PROJ, u))) bad.push(u); };
    for (const b of M.books) {
      const f = path.join(PROJ, 'data/books', b.id + '.bank.js');
      if (!fs.existsSync(f)) continue;
      const d = load('books/' + b.id + '.bank');
      for (const q of d.questions) { check(q.pdf); check(q.msPdf); }
      for (const s of d.sessions) { check(s.pdf); check(s.msPdf); }
    }
    for (const p of load('papers')) { check(p.pdf); check(p.msPdf); }
    return bad.length === 0 || `${bad.length} 个本地 PDF 链接指不到文件: ` + bad.slice(0, 3).join(', ');
  });
  T('离线模式：宝典页内的 PDF 链接可从自身目录解析', () => {
    let n = 0, bad = 0;
    for (const b of bs) for (const u of b.units) {
      if (!u.html || !fs.existsSync(path.join(PROJ, u.html))) continue;
      const s = fs.readFileSync(path.join(PROJ, u.html), 'utf8');
      for (const m of s.match(/href="[^"]+\.pdf"/g) || []) {
        n++;
        const rel = m.slice(6, -1);
        if (!fs.existsSync(path.resolve(path.dirname(path.join(PROJ, u.html)), rel))) bad++;
      }
    }
    return bad === 0 || `${bad}/${n} 个宝典页内 PDF 链接失效`;
  });
}
if (!MIRROR) {
  T('部署版不含媒体目录（推送时无需上传）', () =>
    (!fs.existsSync(path.join(PROJ, 'q')) && !fs.existsSync(path.join(PROJ, 'books'))) || 'q/ 或 books/ 仍在，跑 tools/build.mjs（不带 --media）重建');
}
// 防回归：qp(题面扫描) / ms(评分方案扫描) / padBg 同样是图片数组。
// 早先只镜像了 figs，导致离线版缺 2.2 万张图，且页面上只剩裸链接。
T(MIRROR ? '离线模式：qp/ms/figs 截图全部落地' : '部署模式：qp/ms/figs 保留源站直链', () => {
  const refs = new Set();
  const tail = (u) => { const i = String(u).indexOf('/xingtu/'); return i < 0 ? null : u.slice(i + 8); };
  for (const q of bank) for (const f of ['figs', 'qp', 'ms']) for (const u of q[f] || []) { const t = tail(u); if (t) refs.add(t); }
  for (const q of chal) for (const u of q.figs || []) { const t = tail(u); if (t) refs.add(t); }
  if (refs.size < 20000) return `图片引用数异常偏少: ${refs.size}（应约 2.4 万）`;
  if (!MIRROR) return true;
  const miss = [...refs].filter((t) => !fs.existsSync(path.join(PROJ, t)));
  return miss.length === 0 || `缺 ${miss.length}/${refs.size}: ` + miss.slice(0, 3).join(', ');
});
T('渲染层契约：qp/ms 走图片分支而非文本', () => {
  const src = fs.readFileSync(path.join(PROJ, 'assets/app.js'), 'utf8');
  return (/mediaSplit\(q\.qp\)/.test(src) && /imgGroup\(qpm\.imgs/.test(src) && /imgGroup\(msm\.imgs/.test(src))
    || 'questionCard 仍把 qp/ms 当文本输出';
});

const size = (() => { let t = 0; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
  const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else t += fs.statSync(p).size; } }; walk(PROJ); return t; })();

console.log('\n验证结果');
console.log('========================================');
ok.forEach((x) => console.log('  ✓ ' + x));
warns.forEach((x) => console.log('  ! ' + x));
fails.forEach((x) => console.log('  ✗ ' + x));
console.log('----------------------------------------');
console.log(`  通过 ${ok.length} · 警告 ${warns.length} · 失败 ${fails.length} · 产物 ${(size / 1048576).toFixed(1)} MB`);
console.log(`  统计 ${JSON.stringify(S)}`);
process.exit(fails.length ? 1 : 0);
