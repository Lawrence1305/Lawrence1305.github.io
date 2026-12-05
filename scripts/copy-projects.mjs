/**
 * 把仓库里的独立小应用（projects/*）复制进构建产物 dist/projects/*。
 *
 * 这些应用是自包含的静态页面，不走 Astro 的打包管线；此前 dist/ 里没有它们，
 * 所以 src/content/projects/*.md 里的 demoUrl 在线上一直是 404。
 * 现在 npm run build 会自动带上。
 *
 * 用法：node scripts/copy-projects.mjs [--only <name>] [--exclude-images]
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'projects');
const DST = path.join(ROOT, 'dist', 'projects');
const argv = process.argv.slice(2);
const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : null;

/** 只搬运该跑的东西：源码、数据与图片，跳过抓取缓存与依赖目录 */
const SKIP_DIRS = new Set(['node_modules', '__pycache__', '.git', '.screenshots', '.venv', 'test_sample']);
// config.local.json：AI Grader 的本地默认 API 配置（含密钥），只留本机，不进 dist
const SKIP_NAMES = new Set(['.DS_Store', 'Thumbs.db', 'config.local.json']);
const TEXT_EXT = new Set(['.html', '.htm', '.css', '.js', '.mjs', '.cjs', '.json', '.md', '.txt', '.svg', '.webmanifest']);
const BIN_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.woff', '.woff2', '.ttf', '.otf', '.pdf', '.mp3', '.wav', '.m4a']);

let files = 0;
let bytes = 0;

function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
      copyTree(path.join(src, entry.name), path.join(dst, entry.name));
      continue;
    }
    if (SKIP_NAMES.has(entry.name)) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!TEXT_EXT.has(ext) && !BIN_EXT.has(ext)) continue;
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    fs.copyFileSync(s, d);
    files += 1;
    bytes += fs.statSync(s).size;
  }
}

if (!fs.existsSync(SRC)) {
  console.log('[copy-projects] 没有 projects/ 目录，跳过');
  process.exit(0);
}
if (!fs.existsSync(path.join(ROOT, 'dist'))) {
  console.error('[copy-projects] dist/ 不存在，请先 astro build');
  process.exit(1);
}

// dist/projects/ 同时也是 Astro 的 /projects 路由页（dist/projects/index.html）。
// 所以只清理源码里那几个应用自己的子目录，绝不整体删除 dist/projects/。
for (const name of fs.readdirSync(SRC)) {
  const p = path.join(SRC, name);
  if (!fs.statSync(p).isDirectory()) continue;
  if (only && only !== name) continue;
  const target = path.join(DST, name);
  fs.rmSync(target, { recursive: true, force: true });
  copyTree(p, target);
  console.log(`[copy-projects] ${name} → dist/projects/${name}`);
}
/* xingtu-library 的 data/ 与 drills/ 是 gitignore 的生成物：
   少了它们，资料库上线后只会显示「载入失败」而不是报错，很容易漏掉。 */
if (!only || only === 'xingtu-library') {
  const xt = path.join(DST, 'xingtu-library');
  if (!fs.existsSync(path.join(xt, 'data/manifest.js'))) {
    console.warn('[copy-projects] ⚠ xingtu-library 缺少 data/manifest.js —— 部署后资料库无法载入。');
    console.warn('[copy-projects]   先生成（projects/xingtu-library/tools/build.mjs），或在服务器上从 /mnt/website/xingtu-data 注入。');
  }
}
console.log(`[copy-projects] 共 ${files} 个文件，${(bytes / 1048576).toFixed(1)} MB`);
