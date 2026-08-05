# Lawrence 的个人网站

Lawrence 的个人网站,同时提供**国际考试时间表查询工具**。基于 Astro 5 + Tailwind CSS + DaisyUI 构建,部署于 <https://ylawrence.top>,源码托管在自建的 Gitea 服务器。

## 功能

- 个人介绍、简历、联系页与博客文章
- 考试时间表查询:聚合 **Cambridge International**、**OxfordAQA**、**Pearson (Edexcel)** 三大考局的 IGCSE 与 A Level(含 AS/A2)考试安排
- 支持按考局、等级、科目(中英文均可)搜索,并可按时间排序浏览
- 勾选个人参加的考试后,可导出**按时间排序的学生专属 Excel** 文件
- 考试数据每日定时从英国文化教育协会(BC)中国官网的报名指南及 Pearson 官方时间表自动同步

## 项目结构

```text
src/
  pages/          Astro 路由页面(index / about / contact / cv / projects / exams / blog / 404 / rss)
  components/     通用组件(Header、Footer、ExamTimetable 等)
  layouts/        页面布局(BaseLayout、PostLayout)
  content/        Markdown 内容集合 + Zod schema 校验
  data/           exams.json(考试数据)、meta.json(数据来源与系列信息)
  scripts/        前端脚本(考试表格渲染、Excel 导出)
scripts/          数据同步脚本(sync_exams.py、parsers/、sync-and-push.ps1、server-sync.sh)
tests/            pytest 测试与测试夹具(fixtures/)
projects/         独立遗留应用(book_splitter、Question_Extractor、Scene_Splitter)
```

## 本地开发

```bash
npm install        # 安装依赖
npm run dev        # 启动开发服务器(http://localhost:4321)
npm run build      # 构建静态站点到 dist/,同时校验内容集合
npm run preview    # 本地预览生产构建
```

## 考试数据同步

同步脚本抓取 BC 官网三个考局的报名指南 PDF 以及 Pearson 官方时间表(Excel),解析后写入 `src/data/exams.json` 和 `src/data/meta.json`。

```bash
npm run sync        # 仅同步数据,不提交
npm run sync:push   # 同步数据,有变化则提交并推送到 Gitea(Windows 一键脚本)
```

服务器端可配置 crontab 每日 08:00 运行 `scripts/server-sync.sh` 自动同步并推送(需提前将 Gitea token 写入 `/root/.gitea-sync-token`,详见脚本头部注释)。

同步依赖 Python 3,以及 `scripts/requirements.txt` 中的 `pdfplumber`、`requests`、`openpyxl`。

## 测试

```bash
python -m pytest tests/ -v
```

测试覆盖各考局解析器与同步流程,测试夹具位于 `tests/fixtures/`。

## 部署与远程仓库

- **远程仓库**:仅使用自建 Gitea(origin 指向 `http://8.135.45.182:3000/Lawrence/Lawrence1305.github.io.git`),不再使用 GitHub / GitCode
- **站点部署**:`npm run build` 生成 `dist/`,由服务器托管到 <https://ylawrence.top>

## 代码规范

提交信息遵循 Conventional Commits(`feat:`、`fix:`、`docs:`、`chore:`、`refactor:`),详细约定见 [AGENTS.md](AGENTS.md)。
