---
title: "星图资料库 · IGCSE/A-Level 数学讲义与真题复刻"
description: "把星图平台的 24 科单元讲义、7900+ 道真题与官方评分点、挑战题、基础训练出题器、27 套电子宝典与 TMUA / STEP / 牛剑面试题库完整复刻为站内离线资料库。"
techStack: ["JavaScript", "HTML", "CSS", "KaTeX", "Node.js"]
demoUrl: "/projects/xingtu-library/"
heroImage: "/images/projects/xingtu-library/hero.webp"
date: 2026-11-29
featured: true
metrics:
  - label: "真题"
    value: "7,906"
    note: "其中 5,895 题带官方评分点"
    accent: true
  - label: "单元讲义"
    value: "162"
    note: "3,236 个讲解小节"
  - label: "挑战题"
    value: "2,280"
    note: "含答案、提示与详解"
  - label: "电子宝典"
    value: "27 套"
    note: "217 个单元页 + 244 个 PDF"
  - label: "真题卷"
    value: "881"
    note: "QP / MS 原件索引"
  - label: "面试题"
    value: "1,247"
    note: "逐题补齐解析"
gallery:
  - src: "/images/projects/xingtu-library/01-overview.webp"
    caption: "总览：24 科 + TMUA / STEP / 面试 / 宝典入口与统计"
  - src: "/images/projects/xingtu-library/02-subject-units.webp"
    caption: "科目单元表：考点、题量、讲义与练习小节数（EDX-P1 · 9 单元 / 278 题 / 28 卷）"
  - src: "/images/projects/xingtu-library/03-handout.webp"
    caption: "单元讲义：知识区 → 方法 → 讲解小节，公式全部本地 KaTeX 渲染（EDX-P1 U8 微分）"
  - src: "/images/projects/xingtu-library/04-bank-markscheme.webp"
    caption: "真题库：按单元 / 年份 / 层级筛选，每题展开官方评分点与原件 PDF（CIE-0580 · 986 题）"
  - src: "/images/projects/xingtu-library/05-drill-generator.webp"
    caption: "基础训练出题器：源站生成器源码原样复刻，可无限出题并逐空判分"
  - src: "/images/projects/xingtu-library/06-book-reader.webp"
    caption: "电子宝典阅读器：原书页面内嵌，另有全册 / 单元 PDF 直链"
  - src: "/images/projects/xingtu-library/07-tmua.webp"
    caption: "TMUA：550 道专项题，正确选项高亮，附详解与逐个错误选项的错因"
  - src: "/images/projects/xingtu-library/08-step-island.webp"
    caption: "STEP 星岛：方法卡 + 五层递进题目，分步解法逐段展开（poly 岛 103 条）"
  - src: "/images/projects/xingtu-library/09-interview.webp"
    caption: "牛剑面试：星系 → 簇 → 题目，含结论、参考解析与讲解（微积分星系 244 条）"
  - src: "/images/projects/xingtu-library/10-papers.webp"
    caption: "真题卷目录：881 张卷的 QP / MS 索引，可一键导出 CSV"
---

一个自包含的静态数学资料库。它把星图（Xingtu Starmap）在线平台上的教学资料结构化落地，
在浏览器里离线可用：讲义、题库、评分点答案、出题器与电子宝典集中在同一套导航下。

按用途**只保留资料本体**——排课、班级、学生档案、督学、作业批改队列、排行榜、学习进度、
AI 阅卷额度与会员支付都不在复刻范围内。

### 复刻了什么

- **24 科 · 162 个单元**：Edexcel IAL 14 科与 Cambridge IGCSE / A-Level / 高数 10 科，
  双语考点名与星图结构完整保留
- **单元讲义**：知识区 → 方法 → 讲解小节的三层结构，含公式法则表、易错点与双语术语表
- **真题库**：每题带来源卷、年份季别、单元标签、层级、题图，以及官方评分点
  （M / A / B 分数码逐条拆解），可直接指回 QP 与 MS 原件
- **挑战题**：第三级训练题，答案、评分细则、提示与分步详解齐全
- **基础训练出题器**：154 个单元的生成器**源码**原样复刻，配同款 DLIB 工具库与
  线性同余种子随机，同一 seed 出同一题，可无限重出并逐空判分
- **电子宝典**：27 套 · 217 个单元页 + 244 个 PDF 入口
- **TMUA**：550 道专项题，答案、详解与逐个错误选项的错因全部保留；另有 9 套限时模考
- **STEP 2/3**：24 个专题星岛、158 条方法、1163 道题与练习，五层递进
- **牛剑面试**：6 大星系 1247 道思维题，逐题补齐题干、选项、分步、提示与参考解析

### 技术要点

- **纯静态、零依赖运行时**：数据层输出为可被 `<script>` 直接加载的 JS（`window.XTL`），
  双击 `index.html` 就能用，不需要 HTTP 服务，也不涉及 CORS
- **公式全部走本地 KaTeX**（含 60 个字体文件），不请求外部 CDN
- **两种产物、一份数据**：部署版只含文本资料（约 40 MB），题图与宝典页走源站直链；
  离线镜像版把 2086 张题图、993 张宝典插图、217 个宝典页与 1977 个 PDF 全部落地（约 1.6 GB）。
  两者靠哨兵文件 `data/mirror.js` 自动切换，图片另有 `onerror` 回落
- **抓取原始文件是 `window.XXX = ...` 形式**（含 `String.raw` 模板），构建器在 Node 里用
  `new Function` 沙箱求值后序列化，兼容 `FULL_BANK` / `P1_FULL_BANK` 等历史命名差异
- **通用递归渲染器**处理 STEP 这类字段形态不统一的资料，源数据里的每个字段都会落到页面上，
  不会因为结构不认识而被静默丢掉
- 界面沿用主站的玻璃拟态令牌（夜色 + 香槟金、5–14% 白填充、40px 模糊、≥16px 圆角、
  500ms `cubic-bezier(0.16, 1, 0.3, 1)`），不引入任何组件库

### 质量把关

- `tools/verify.mjs`：33–36 项数据完整性与引用一致性检查（讲义齐全、题图落地、
  链接可解析、答案覆盖率、无 404 占位文件混入）
- `tools/qa-routes.mjs`：39 条路由的浏览器渲染验收，抓未捕获异常、破图与资源 404
- `tools/shot-evidence.mjs`：把每张截图对应路由的 DOM 事实（条目数、公式节点数、
  图片加载情况）打成文字证据

### 已知的边界

- TMUA 的 9 套模考复刻了完整题干与选项，但**答案拿不到**：源站把它放在学生提交与判分流程里，
  教师账号的 `check` / `submit` 接口都不返回答案，题目的 `origin` 编号也不在可取的集合内。
  550 道专项题的答案与错因是完整的。
- 部署版的题图、宝典页与 PDF 指向源站 CDN（匿名可访问，已实测）。源站若下线，这部分会失效，
  文本资料与答案不受影响；跑一次 `tools/make-offline.mjs` 即可把资源全部落到本地。
