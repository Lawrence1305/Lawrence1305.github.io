# 星图（Xingtu Starmap）公开层逆向报告

目标：`https://aleveltoolbox.com/xingtu-tower/`
日期：2026-11-29 · 方法：clean-room（仅公开资源），未使用任何账号凭据
采集工具：Craft Anything v0.6.1（`settings_show` / 工具目录）、本机 headless Chrome（截图与 DOM）、直接 HTTP 取公开文档

> 边界说明：本报告只用匿名可访问的资源（HTML、CSS、JS、`llms.txt`、`ai-facts.json`、`sitemap.xml`、`robots.txt`、响应头、单次状态码探测）。题库、讲义、答案、宝典 PDF 全部位于 `/xingtu-tower/api/` 鉴权之后，本次未尝试、也不会用账号去取。可复用的是**架构与内容模型**，不是别人的语料。

---

## 一、整体判断

星图是**一个「营销/SEO 静态站」+「登录后的训练型 Web App」**的双层结构，共用 nginx 与 `/xingtu-tower/` 路径前缀。没有前端框架痕迹，是手写 HTML/CSS/JS + 原生 PWA。

| 层 | 路径 | 特征 | 证据 |
|---|---|---|---|
| 公开宣传 / GEO 层 | `/xingtu-tower/guide/**` | 无扩展名 URL、**完全没有 JavaScript**、只有 JSON-LD | `guide/` 页内 `<script>` 仅 3 个 `type="application/ld+json"`；无任何框架标记（无 `__NEXT_DATA__` / `data-reactroot` / `ng-version` / `x-data` / `type="module"`） |
| 应用层 | `/xingtu-tower/*.html` | 真实静态文件（ETag / Last-Modified）、手写脚本、查询串版本化 | `login.html`：`js/tower-config.js`、`js/pwa.js?v=2`、`js/sales-qr.js`、2 段内联脚本、`tower.css`、`css/pwa.css?v=2`、`manifest.webmanifest` |

`?v=2` 这种手工版本号说明**没有打包器**（无 hash 命名、无 chunk 图），部署形态接近「改文件直接上传」。

## 二、基础设施指纹

```
Server: nginx/1.14.1
X-Cache-Lookup: Cache Miss,Cache Miss
X-NWS-LOG-UUID: 12473110086388576505        ← CDN 日志头（网宿系命名）
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Frame-Options: SAMEORIGIN
X-Content-Type-Options: nosniff
X-XSS-Protection: 1; mode=block
Link: <.../llms.txt>; rel="alternate"; type="text/markdown"    ← HTTP 头级别的 LLM 入口声明
Cache-Control: public, max-age=3600   （guide 页）
Cache-Control: no-cache + ETag        （*.html 应用页）
```

- 静态站前置 CDN，nginx 回源。
- `nginx/1.14.1`（2018 系列）版本对外裸奔，属于可改进项，不影响功能。
- `X-XSS-Protection` 已废弃、`X-Frame-Options` 未配 CSP —— 说明是运维习惯式加固，没有单独的 CSP 策略。

## 三、鉴权与 API 形态（最小化探测）

```
POST /xingtu-tower/api/login     → 401   （端点存在，空 body 被拒）
GET  /xingtu-tower/api/login     → 404   （方法限定，GET 不受理）
GET  /xingtu-tower/api/register  → 404
GET  /xingtu-tower/home.html     → 200   （返回 30587 字节，canonical 指向 login.html）
```

- API 与页面同源同前缀：`{window.TOWER.base}/api/*`，JSON in/out。
- 登录表单字段：`username`、`pw`/`password`、`regPw`、身份二选一 `student|teacher`、`agreeCheck`（协议勾选）；**无手机验证码**，与 FAQ 中「免手机验证码自助注册」一致。
- `home.html` 对匿名访客返回的其实是登录页同一模板（canonical = login.html），且公开字节里题库正文关键词命中 14 处全是导航/说明文案 —— **内容确实只在鉴权后的 API 里**，静态外壳没有漏料。

## 四、PWA 实现

`sw.js`（站点根，缓存名 `xt-pwa-v2`）：

- `install` 预缓存 `./offline.html` 与 **`/vendor/katex/fonts/`**
- `activate` 清理旧版缓存；`fetch` 为 network-first 兜底离线页
- `manifest.webmanifest`：`display: standalone`、`orientation: any`、`start_url: "./"`、`scope: "./"`
- `js/pwa.js`（15.7 KB，IIFE + `window.__XT_PWA_INIT__` 幂等守卫）专门处理：
  - 兼容根路径 `/` 与子路径 `/xingtu-tower/` 两套部署
  - iPadOS / iOS 17–26 / Android 14–16 / macOS Safari / Chrome / Edge / **微信与 QQ 内置浏览器**的安装引导
  - `beforeinstallprompt` 接管、`navigator.standalone` 检测、安装提示条与 toast

公式渲染走**本地 vendor 的 KaTeX**（不是 CDN、不是 MathJax），字体被预缓存 → 离线也能正常显示数学。这是全站体验的地基。

## 五、最值钱的部分：GEO / LLM 可见性工程

这是星图真正成体系的做法，也是你站上当下最缺的东西。

1. 三份机器可读文档，且都做了 HTML 级 + HTTP 级双重声明：
   - `llms.txt`（索引 + 27 科摘要 + FAQ）
   - `llms-full.txt`（完整双语大纲）
   - `ai-facts.json`（`schema_version: "1.0"`、`updated_at: "2026-11-29"`，含 `entity / urls / stats / pricing / features / subjects / faq`）
2. 每个 guide 页 `<head>` 里 `<link rel="alternate" type="text/markdown">` 指向这三份，外加响应头 `Link: rel="alternate"`。
3. 每页 2–3 个 JSON-LD 块（Organization / Course / FAQPage）。
4. `robots.txt` 是一份「Search & AI Crawler Policy」，逐条 Allow 自己的 GEO 入口，并在注释里把 llms / ai-facts 当 API 公布。
5. 结构化内容模型：`subject → units[] → {id, zh, en}`，配 `question_count`、`baodian_available`、`exam_code`、`board`、`level`。数字全部可被外部校验（162 单元 / 8843 题 / 11000+ 总题量）。

**为什么有效**：LLM 与 AI 搜索在回答「IGCSE 0580 怎么刷」「Edexcel P1 有哪些单元」这类问题时，能直接吃掉 `ai-facts.json` 的表格化事实，而不是从博客散文里猜。它把「科目目录」变成了可被引用的数据源。

## 六、产品与内容模型（从公开文档归纳）

- **三级训练闭环**：基础夯实（程序化变式题 + AI 助教追问）→ 真题演练（按考点归类的历年真题 + Mark Scheme 踩分点 AI 批改）→ 挑战进阶（压轴 + 限时模考 + 错题轨迹）。
- **知识星图**：科目 → 单元 → 考点；STEP 用「25 个专题星岛 / 五层递进」，面试用「6 大星系 / 1247 题」——同一个模型换皮表达，UI 成本极低。
- **AI 配额经济学**：GO ¥0（15 次/月）→ Pro ¥299（300 次/月）→ Ultra ¥899（1200 次/月）+ 加油包 ¥10/50、¥29/160、¥59/350。扣次规则写明：解答题 1 次、助教追问 0.5 次、选择题秒判与批改失败**不扣次**、申诉复核免费。
- **隐私即卖点**：作答照片「只在请求内存流转，不落盘、不入库、不进日志」——直接对着家长/未成年用户的不信任来写。
- **教师工作台**：班级码 `C-1024` / 学生码 `S-xxxx` 绑定、跨 27 科选题组卷、限时模考（自定义 A\*-U 分数线与宽限）、逐题得分矩阵、一键 A4 试卷+答案卷打印。免费，用来做学校渠道获客。

## 七、迁移到你的站：可以立刻做的三件事

### 1. 抄 GEO 工程（最高性价比）
你站上已有 `sitemap-index.xml` + `rss.xml`，缺机器可读层。建议：
- 新增 `public/llms.txt`：一屏讲清你是谁、教什么、有哪些工具、外链到哪。
- 新增 `src/data/site-facts.json` 驱动的 `/llms-full.txt` 与 `/ai-facts.json` 生成脚本。
- 在 `SiteHead.astro` 补 `<link rel="alternate" type="text/markdown">`，并在 Caddyfile 给 `/llms.txt` 加 `Link` 响应头。
- 给 `/exams` 加 JSON-LD（`Course` / `ItemList`），给博客加 `Article`/`FAQPage`。
> 注意：你的数据必须来自 `src/data/exams.json` 这类你自己解析的事实，不要照抄星图的题量数字。

### 2. 抄内容模型，不抄内容
用你自己的讲义搭 `resources` 集合：`board → subject → unit → {note, drill, pastpaper, solution}`，双语 `zh/en` 字段照它的结构走（这套结构本来就是考纲的公共同义词）。加上 `question_count` 之类的**你自己算得出来**的真实计数。

### 3. 抄交互形态
- KaTeX 本地 vendor + 预缓存（数学站刚需，你现在完全没有公式渲染层，`F = ma` 还是纯文本）。
- PWA：`manifest.webmanifest` + 一个 network-first 的 `sw.js` + `offline.html`，重点适配 iPad 与微信内置浏览器。
- 「三级训练」式的题目页骨架 + 组卷 A4 打印视图（`@media print` 单独一套样式），这块能直接接你已有的 `excel.ts` 导出思路。

---

## 附：本次采集物

- `.screenshots/xingtu/guide.png`（1440）、`courses.png`、`pricing.png`、`login.png`、`m-guide.png`（430）
- 文本证据：`llms.txt`、`ai-facts.json`、`sitemap.xml`、`robots.txt`、`js/tower-config.js`、`js/pwa.js`、`sw.js`、`manifest.webmanifest`、响应头样本
- 未采集：任何 `/xingtu-tower/api/` 的鉴权响应、题库、讲义、答案、宝典 PDF

## 附：Craft Anything 引擎状态

`doctor` healthy（ok 5 / warn 0 / fail 0）；模式 `clean-room`、`allow-run` 关。
`web_site_open` / `web_site_capture` / `web_page_states_capture` 属「会执行目标代码」类工具，被 `ask_before_running: true` 拦住，需要你在 Craft Anything 设置里放行或逐次批准。若要把它的排版与交互量到 CSS 变量级别（字体阶、间距、断点、阴影），放开该开关后跑 `web_site_capture` + `web_page_states_capture` 即可，我可以据此出一份对照样式表。
