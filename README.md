# Lawrence 的个人网站

Lawrence 的个人网站，同时提供**国际考试时间表查询工具**。基于 Astro 5 + Tailwind CSS 构建，采用「玻璃拟态（夜间光学）」设计系统，部署于 <https://ylawrence.top>。

## 功能

- 个人介绍、简历、联系页与博客文章
- 考试时间表查询：聚合 **Cambridge International**、**OxfordAQA**、**Pearson (Edexcel)** 三大考局的 IGCSE 与 A Level（含 AS/A2）考试安排
- 支持按考局、等级、科目（中英文均可）搜索，并可按时间排序浏览
- 勾选个人参加的考试后，可导出**按时间排序的学生专属 Excel** 文件
- 考试数据从英国文化教育协会（BC）中国官网的报名指南及 Pearson 官方时间表解析同步

## 设计系统

站点视觉由一套玻璃拟态令牌驱动，改样式先看 `src/styles/tokens.css`，不要在各页面里硬编码颜色。

| 层 | 文件 | 职责 |
|---|---|---|
| 字体 | `src/styles/fonts.css` | 自托管 Inter 400/500/600（`public/fonts/*.woff2`，来自 `@fontsource/inter`），不依赖 Google Fonts |
| 令牌 | `src/styles/tokens.css` | 颜色、字号、间距、圆角、光学参数、缓动曲线（CSS 变量） |
| 令牌（同源） | `src/styles/tokens.mjs` | 同一套色值导出给 Tailwind 主题，避免两处漂移 |
| 基础 | `src/styles/base.css` | 夜色底、光源层（三个大半径柔光斑）、焦点环、减少动态效果 |
| 组件 | `src/styles/components.css` | `.glass` / `.btn-cta` / `.field` / `.stat` / `.nav` / `.timeline` / `.table-night` / `.prose-night` |
| 主题映射 | `tailwind.config.mjs` | 把令牌映射成 `text-moonlight`、`rounded-card`、`shadow-glass` 等工具类 |

约束（写页面时同样要遵守）：玻璃填充只用 5%–14% 的白；模糊 40px 起并叠加 `saturate(180%)`；阴影必须三层；香槟金 `#e4b863` 只给每页唯一一个实心 CTA 与关键数字；过渡统一 500ms `cubic-bezier(0.16, 1, 0.3, 1)`。

## 项目结构

```text
src/
  config/site.ts        站点单一事实源（标题、导航、学科、资历、学生反馈等文案）
  components/
    layout/             SiteHead、SiteHeader、SiteFooter、NightStage（光源层）
    ui/                 PageHead、StatTile、IconCheck 等原子组件
    cards/              SubjectCard、ProjectCard、PostRow
    cv/TimeLine.astro   简历时间线
    exams/              ExamTimetable（考试筛选与表格）
  layouts/              BaseLayout、PostLayout
  lib/                  content.ts（内容读取与分页常量）、seo.ts、format.ts
  content/              Markdown 内容集合 + Zod schema（含 draft 字段）
  data/                 exams.json、meta.json
  pages/                路由页面（index / about / cv / blog / projects / exams / contact / 404 / rss）
  scripts/              前端脚本（考试表格渲染、Excel 导出、类型与标签映射）
  styles/               设计令牌与样式层
scripts/                数据同步脚本（sync_exams.py、parsers/、sync-and-push.ps1）与 qa-glass.mjs
tests/                  pytest 测试与夹具（fixtures/）
projects/               独立小应用（book_splitter、Question_Extractor、Scene_Splitter、xingtu-library）
```

## 本地开发

```bash
npm install        # 安装依赖
npm run dev        # 启动开发服务器(http://localhost:4321)
npm run build      # 构建静态站点到 dist/（校验内容集合，再把 projects/ 复制进 dist/projects/）
npm run preview    # 本地预览生产构建
```

## 视觉验收

`npm run qa:glass` 用无头 Chrome 的 CDP 协议逐页读取**真实计算样式**并断言设计规范，不是靠肉眼描述：

```bash
# 1. 先起预览服务
npm run preview

# 2. 另开一个 Chrome（无头 + 调试端口）
"C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new --no-sandbox `
  --remote-debugging-port=9333 --user-data-dir="$env:TEMP\qa-profile" about:blank

# 3. 跑验收（8 个页面 × 桌面/移动两个视口 = 16 项）
npm run qa:glass http://localhost:4321
```

检查项包括：横向溢出、玻璃面板的模糊/饱和度/描边/三层阴影、玻璃填充不超过 15%、首屏满玻璃面板不超过 3 个、可见实心香槟 CTA 每页不超过 1 个、导航模糊、每页恰好一个 `h1`、表单控件都有无障碍名字、考试表格与筛选渲染、图片加载、过渡时长、`prefers-reduced-motion` 下动画停止、Tab 键焦点环可见。退出码非 0 即有失败项。

## 考试数据同步

同步脚本抓取 BC 官网三个考局的报名指南 PDF 以及 Pearson 官方时间表（Excel），解析后写入 `src/data/exams.json` 和 `src/data/meta.json`。

```bash
npm run sync        # 仅同步数据，不提交
npm run sync:push   # 同步数据，有变化则提交并推送（Windows 一键脚本）
```

> 日常同步跑在深圳 ECS 上（每周一 08:00，见「部署」），本地 `npm run sync:push` 只用于手动补一次；它依赖可推送的 `origin`，当前已指向 GitHub。

同步依赖 Python 3，以及 `scripts/requirements.txt` 中的 `pdfplumber`、`requests`、`openpyxl`。

## 测试

```bash
python -m pytest tests/ -v
```

测试覆盖各考局解析器与同步流程，测试夹具位于 `tests/fixtures/`。

## 部署

- **构建产物**：`npm run build` 生成 `dist/`；随后 `scripts/copy-projects.mjs` 把 `projects/` 下的独立小应用复制进 `dist/projects/`，`src/content/projects/*.md` 里的 `demoUrl` 才在线上可用（该脚本只重建应用自己的子目录，不会碰 Astro 生成的 `/projects/index.html`）
- **体积提示**：`xingtu-library` 含离线题库、讲义与题图镜像，`dist/` 约 200 MB；只想发主站可以先 `npm run astro -- build` 再按需 `node scripts/copy-projects.mjs --only <name>`
- **线上托管**：阿里云 ECS（`cn-shenzhen`）上的 Caddy 容器，把 `/mnt/website/Lawrence1305.github.io/dist` 以只读方式挂到容器内 `/srv/website` 对外提供 <https://ylawrence.top>
- **发布方式**：把新的 `dist/` 覆盖到服务器上述目录即可（无需重启容器）；服务器侧配置见 `/mnt/caddy/Caddyfile` 与 `/mnt/caddy/docker-compose.yml`
- **远程仓库**：`origin` 指向 <https://github.com/Lawrence1305/Lawrence1305.github.io>（原自建 Gitea 已于 2026-11-29 下线并从远端移除）
- **考试数据同步**：跑在**深圳 ECS 上**（`/usr/local/bin/exam-sync-cron.sh`，**每天 08:00**，源码见 `scripts/server-sync.sh`），而不是 GitHub Actions —— 英国文化协会的报名页与 PDF 从中国网络可正常抓取，但 GitHub hosted runner 自 2026-08-05 起一直取不到，而旧脚本失败后仍 `exit 0`，导致连续 117 天静默使用过期数据。新脚本在任何考局回退缓存时**以非 0 退出**；只有行数据或考季真的变了才提交（避免历史上那种只改 `generatedAt` 的空提交），然后构建并**就地**部署 dist
- **GitHub Actions**：只保留 `deploy.yml`（push 到 main 时构建并发布 Pages）。ECS 推送数据后会触发它，两端内容一致
- **凭据**：服务器推送用的 PAT 放在 `/root/.github-sync-token`（600，root 属主），脚本运行时读取、不写进任何 remote URL 或提交；输出统一脱敏。建议改用**仅对该仓库 contents:write 的 fine-grained token**，并定期轮换

## 代码规范

提交信息遵循 Conventional Commits（`feat:`、`fix:`、`docs:`、`chore:`、`refactor:`），详细约定见 [AGENTS.md](AGENTS.md)。
