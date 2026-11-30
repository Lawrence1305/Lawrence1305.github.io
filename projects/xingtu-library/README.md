# 星图资料库 · Xingtu Library Mirror

Lawrence 站内的独立小应用：把星图（Xingtu Starmap）在线平台的**教学资料**完整复刻成
一个纯静态、离线可用的题库 + 讲义 + 电子宝典浏览器。

- 线上入口：<https://ylawrence.top/projects/xingtu-library/>
- 本地：直接双击 `index.html` 就能用（数据层是 `<script>` 可加载的 JS，不依赖 HTTP 服务）
- 复刻范围：**只有资料本体**。排课、班级、学生档案、督学、作业批改队列、排行榜、
  学习进度、AI 阅卷额度、会员与支付等教务内容一律不收录。

## 里面有什么

| 板块 | 内容 |
|---|---|
| 科目 | 24 科（Edexcel IAL 14 + Cambridge IGCSE/A-Level/高数 10）· 162 个单元 |
| 单元讲义 | 知识区 → 方法 → 讲解小节，共 3236 节，含公式法则表、易错点、双语术语表 |
| 真题库 | 7906 题，其中 5895 题带官方评分点（M / A / B 码逐条），按单元 / 年份 / 层级 / 标签筛选 |
| 挑战题 | 2280 题，含答案（`final`）、评分细则（`rubric`）、提示与分步详解 |
| 基础训练出题器 | 154 个单元的出题生成器源码，运行时按种子生成题目 + 分步解法 + 逐空判分 |
| 电子宝典 | 27 套 · 217 个单元页离线镜像（含 993 张插图）· 244 个 PDF 直链 |
| 真题卷目录 | 881 张卷的 QP / MS 原件索引，可导出 CSV |
| TMUA | 550 道专项题（答案 + 详解 + 逐个错误选项错因）+ 9 套限时模考（题干与选项） |
| STEP 2/3 | 24 个专题星岛 · 158 条方法 · 1163 道题与练习（基础/进阶/常规/难题/拓展/断层） |
| 牛剑面试 | 6 大星系 1247 道思维题：逐题补齐题干、选项、分步、提示与参考解析 |
| 图片 | 2086 张真题截图 + 167 张面试配图 + 22 张 TMUA 示意图 + 993 张宝典插图 |
| 平台资料 | 官方全景介绍、27 科双语大纲、`llms-full.txt` / `ai-facts.json` |

## 目录结构

```
index.html              单页应用入口（hash 路由）
assets/app.js           路由 + 视图 + 出题器运行时
assets/library.css      玻璃拟态样式（沿用主站 tokens.css 的令牌口径）
data/manifest.js        总清单：科目、单元、统计
data/handouts/<科>/<单元>.js   单元讲义
data/books/<科>.bank.js        真题库（题干 + parts + 评分点 + 来源 PDF）
data/books/<科>.challenge.js   挑战题
data/booksets.js        27 套宝典目录
data/tmua.js  data/step/  data/interview/  data/papers.js
data/step/_islands_source.html 源站 STEP 星岛页（含岛屿与分层定义）
drills/<科>/<单元>.js   基础训练出题器源码（运行时执行）
drills/_lib.js          出题器公共库（DLIB）
books/<科>/<单元>.html  仅离线版：宝典单元页镜像（KaTeX 指向本地）
q/<题号>/<文件>         仅离线版：题目截图与插图
vendor/katex/           本地 KaTeX（js + css + 60 个字体）
tools/build.mjs         数据层构建器（默认部署版；--media 出离线版，--out 可指定输出根）
tools/make-offline.mjs  一键生成离线镜像包 + 链接清单 + CONTENT.md
tools/verify.mjs        数据完整性与引用一致性自检（自动识别两种模式）
tools/qa-routes.mjs     39 条路由的浏览器渲染验收
tools/check-figs.mjs    专项断言：qp/ms 必须是可加载的 img、文本无裸链接、切科筛选不残留
tools/capture-shots.mjs 给主站项目页取运行截图（CDP，1440×900 @2x）
tools/shots_to_webp.py  PNG → WebP 压图并生成 hero（10.8 MB → 0.4 MB）
tools/shot-evidence.mjs 把每张截图对应路由的 DOM 事实打成文字证据
tools/mirror-pdfs.py    可选：把宝典与真题 PDF 也拉到本地
```

### 主站项目页的截图

`src/pages/project/[slug].astro` 会渲染 frontmatter 里的 `heroImage` / `metrics` / `gallery`。
更新截图：

```bash
chrome --headless=new --remote-debugging-port=9222 --window-size=1440,900 --user-data-dir=<tmp> about:blank
python -m http.server 4321 --directory <repo>      # 或直接对 dist 起服务
node tools/capture-shots.mjs                        # → public/images/projects/xingtu-library/*.png
python tools/shots_to_webp.py                       # → 同名 .webp + hero.webp，并删掉 PNG
node tools/shot-evidence.mjs                        # 核对每张截图确实渲染了内容
```

`capture-shots.mjs` 的 `SHOTS` 数组里每条是「文件名 + 路由 + 等待毫秒」，
`open: true` 会先展开该页的「评分点 / 答案」折叠块再截。

## 数据是怎么来的

抓取脚本在仓库根的 `.scrape/xt/` 下（带会话登录，读平台自身公开的静态资源与数据接口）：

```
crawl_units.py           162 个单元讲义
crawl_rest.py            STEP 星岛 / 面试星系 / TMUA 专项题 / 宝典 217 个单元页
crawl_drills.py          154 个出题器 + CIE-P1 历史特例题库
crawl_figs.py            1943 张题干配图（只遍历了 q.figs，漏了 qp/ms）
crawl_figs_full.py       全量题图 24818 张（requests 连接池 + 32 并发，约 88 张/秒）
crawl_figs_missing.py    题库补齐后新增引用到的 143 张图
crawl_book_assets.py     宝典单元页的 993 张插图
crawl_tmua_answers.py    TMUA 550 题的答案 + 详解 + 逐个错误选项错因
crawl_mock_answers.py    9 套模考的探测（源站不返回答案，见下）
crawl_interview.py       1247 道面试题的题干 / 选项 / 分步 / 提示 / 解析
crawl_interview_figs.py  面试配图
crawl_static_refs.py     按产物引用兜底补齐 static/fig|figs|sketch 图片
```

全部脚本按「目标文件已存在则跳过」断点续跑。抓完后重建数据层：

```bash
node tools/build.mjs              # 默认读 ../../.scrape/xt/raw
node tools/build.mjs --no-media   # 只出数据，不复制题图与宝典页
```

原始文件形如 `window.FULL_BANK = {...}`（带 `String.raw` 模板），不是 JSON，
构建器在 Node 里用 `new Function` 沙箱求值后序列化；CIE-P1 用历史命名
`P1_FULL_BANK` / `P1_CHALLENGE`，产物也不在通用路径（`js/p1-bank-full.js`），构建器已适配。

| 题图 | 24818 张：`qp` 题面扫描 11459 + `ms` 评分方案扫描 11191 + `figs` 题干配图 2086 + `padBg` 手写底图 82；另有 993 张宝典插图、167 张面试配图、22 张 TMUA 示意图 |

> **题面与评分方案是图片数组而非文本**：`qp[]` 装题面扫描件、`ms[]` 装评分方案扫描件、
> `figs[]` 是题干配图。渲染层用 `mediaSplit()` 按内容分流成 `<img>`；
> 最初版本把它们当文本输出，页面上就只剩一串裸链接（`tools/check-figs.mjs` 现在盯着这个）。

## 两种产物：部署版（轻）与离线镜像版（全）

同一份抓取数据产出两种形态，**部署时不需要上传重资源**：

| | 部署版（本目录默认） | 离线镜像版 |
|---|---|---|
| 命令 | `node tools/build.mjs` | `node tools/make-offline.mjs [目标目录]` |
| 位置 | `projects/xingtu-library/` | `<仓库根>/offline/xingtu-library/`（已 gitignore） |
| 体积 | **约 40 MB** | 约 210 MB（再 `--pdf` 约 1 GB） |
| 含文本内容 | ✅ 讲义 / 题库 / 答案 / 挑战题 / 出题器源码 / 宝典目录 / 平台文档 | ✅ 同左 |
| 题图 2086 张 | ❌ 走源站直链 | ✅ `q/` |
| 面试/ TMUA / 宝典插图 | ❌ 走源站直链 | ✅ `q/`、`books/_assets/` |
| 宝典单元页 217 个 | ❌ iframe 直接指向源站 | ✅ `books/` |
| PDF（真题 / 评分方案 / 宝典） | 直链 | 直链，或 `mirror-pdfs.py` 落地后改成本地 |
| 是否进 dist / 是否部署 | ✅ 是 | ❌ 否（`.gitignore` 已排除 `offline/`、`q/`、`books/`） |

判别机制很简单：离线版会多写出一个哨兵 `data/mirror.js`。前端启动时探测它——
在则所有重资源用本地路径，不在则改写成源站整链（`assets.aleveltoolbox.com` 与
`aleveltoolbox.com/xingtu-tower/{tmua,interview}/static/…` 均**匿名可访问**，已实测 200）。
图片另加 `onerror` 兜底，本地文件缺失时自动回落到直链。

### 生成本地离线备份

```bash
node tools/make-offline.mjs                      # 默认输出到 <仓库根>/offline/xingtu-library
node tools/make-offline.mjs D:/Backup/xingtu      # 或指到仓库外的任意目录
cd offline/xingtu-library
python -u tools/mirror-pdfs.py --units --papers -j 10  # 把 244 个宝典 PDF 与 881 张卷的 QP/MS 拉全（约 1 GB，落在 pdf/）
python tools/mirror-pdfs.py --rewrite              # 拉完后把链接改写成本地路径
```

> PDF 落在独立的 `pdf/` 目录而**不是 `assets/pdf/`**：`assets/` 会随 `make-offline` 重建被整体覆盖，
> 放进去会被误删。`make-offline` 也只清理自己生成的部分，`pdf/` 原样保留，可断点续跑。

离线包里额外生成：

- `CONTENT.md` — 内容清单（每类资料的数量与所在位置）
- `links/all-links.json` — 全部源站链接的结构化汇总
- `links/papers.csv` — 881 张真题卷的 QP / MS 直链
- `links/booksets.csv`、`links/book-sets.csv` — 宝典单元页与 PDF 直链
- `links/figures.csv` — 全部题图直链

双击离线包的 `index.html` 即断网可用，页面右上角会显示「离线镜像」标记。

## 已知边界

- 部署版的 **题图 / 宝典页 / PDF 都指向源站**：源站若下线，这些会失效（文本资料与答案不受影响，
  全部在 `data/` 里）。需要长期保险就跑一次 `tools/make-offline.mjs` 把资源落到本地。
- **TMUA 9 套模考只有题干与选项，没有答案**：源站把模考答案放在学生提交/判分流程里，
  教师 GO 账号的 `/api/check` 与 `/api/mock/<id>/submit` 都不返回答案，模考条目的 `origin`
  也不在可取的 item 集合内。550 道专项题的答案、详解与逐个错误选项的错因是完整的。
- 牛剑面试的 `core` 条目自带答案与解析；`clusters` 里的 1147 条索引题通过
  `/api/item/<id>` + `/reveal` + `/hint` 逐题补全题干、选项、提示与参考解析。
- 源站少数题目只有 `qp`/`ms` 原始片段而没有展开的评分点，这类题目在库里显示 PDF 入口。
- `drills/` 是源站出题器的**可执行源码**，不是导出的静态题目；渲染逻辑参照源站
  `genItem(k, seed, gi, tier)`，种子随机用同款 LCG，因此同一 seed 出同一题。
- 数据里存在跨科目同名的 skill key（都写进 `window.P1_SKILL_DRILLS`），
  所以 app.js 每切一科都会先清空该全局再加载，避免科目之间串题。

## 自检

```bash
node tools/verify.mjs                      # 33 项数据完整性与引用一致性检查
node tools/qa-routes.mjs [baseUrl] [cdp]    # 39 条路由的浏览器渲染验收（异常 / 破图 / 资源 404）
```

`verify.mjs` 覆盖：讲义文件齐全、题库题数与统计一致、每题至少有题干或小问、
  24818 张 qp/ms/figs 引用全部落地（离线版）或保留直链（部署版）、渲染层契约、
挑战题都有答案载体（blanks / final / rubric / 详解）、宝典页无残留源站直链、
数据里没有残留 `static/…` 相对引用、站内引用的每张图都能落到文件、TMUA 答案与详解、
STEP 每岛有内容、面试索引、真题卷链接、出题器可执行、KaTeX vendor 完整、
没有 404 占位文件混进产物。

`qa-routes.mjs` 需要一个带 CDP 的无头 Chrome（默认 `127.0.0.1:9333`）与一个静态服务：

```bash
chrome --headless=new --remote-debugging-port=9333 --user-data-dir=<tmp> about:blank
python -m http.server 4322 --directory dist
node tools/qa-routes.mjs http://127.0.0.1:4322/projects/xingtu-library/index.html http://127.0.0.1:9333
```

## 随主站发布

`npm run build` 之后 `scripts/copy-projects.mjs` 会把 `projects/` 复制进 `dist/projects/`，
于是项目卡片里的 `demoUrl: /projects/xingtu-library/` 在线上可用
（此前 `projects/` 从未进入 `dist/`，三个旧应用的 demoUrl 一直是 404，现在一并修好）。
