/**
 * 给应用静态资源打内容版本戳，解决「改了 app.js / data，浏览器仍用缓存旧版」。
 *
 * 版本戳 = sha256(去戳后的 app.js + library.css + data/manifest.js) 前 10 位。
 * 写回两处：
 *   index.html   assets/app.js?v=<id>  assets/library.css?v=<id>
 *   app.js       const BUILD = "<id>"  → 之后所有 data/*.js 分块请求自动带 ?v=<id>
 * 幂等：重复执行会先剥掉旧值再重算。
 *
 * 用法：node tools/version-assets.mjs [projectRoot]
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import url from 'node:url';

const PROJ = path.resolve(process.argv[2] || path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..'));
const IDX = path.join(PROJ, 'index.html');
const APP = path.join(PROJ, 'assets/app.js');
const CSS = path.join(PROJ, 'assets/library.css');
const MAN = path.join(PROJ, 'data/manifest.js');
const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '');

const appRaw = read(APP);
if (!appRaw) throw new Error('找不到 assets/app.js');
if (!/const BUILD = "[^"]*";/.test(appRaw)) throw new Error('app.js 缺少 `const BUILD = "";` 占位');

// 归一化：剥掉既有版本，保证可重复执行
const appNorm = appRaw.replace(/(const BUILD = )"[^"]*";/, '$1"";');
const idxNorm = read(IDX).replace(/(assets\/(?:app\.js|library\.css))\?v=[0-9a-f]+/g, '$1');

const id = crypto.createHash('sha256')
  .update(appNorm).update(read(CSS)).update(read(MAN)).digest('hex').slice(0, 10);

fs.writeFileSync(APP, appNorm.replace(/(const BUILD = )"";/, `$1"${id}";`));
// 注意：引用形如 src="assets/app.js"，后面必然紧跟引号，不能用 (?![\"?]) 这类负向断言；
// 先归一化剥掉旧 ?v=，再统一重写。
fs.writeFileSync(IDX, idxNorm
  .replace(/assets\/app\.js(\?v=[0-9a-f]+)?/g, 'assets/app.js?v=' + id)
  .replace(/assets\/library\.css(\?v=[0-9a-f]+)?/g, 'assets/library.css?v=' + id));

const okApp = read(APP).includes(`const BUILD = "${id}";`);
const stamped = (read(IDX).match(/\?v=/g) || []).length;
console.log(`版本戳 ${id} · index.html 加戳 ${stamped} 处 · BUILD 注入 ${okApp ? 'OK' : '失败'}`);
if (!okApp || stamped < 2) process.exit(1);
