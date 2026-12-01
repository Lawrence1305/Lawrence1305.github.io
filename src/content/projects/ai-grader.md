---
title: "AI 作业批改器"
description: "上传作答与可选参考答案 PDF，视觉 AI 逐页阅读手写内容并按评分点批改：答对打勾、逐页插入 LaTeX 渲染的解析页，输出批改后的 PDF 与得分率评语。"
techStack: ["JavaScript", "PDF.js", "pdf-lib", "KaTeX", "OpenAI API"]
demoUrl: "/projects/AI_Grader/index.html"
date: 2026-11-30
featured: true
---

一个面向教师与学生的 AI 作业批改工具。作答与参考答案先被逐页渲染成图片，交给可配置的视觉模型阅读（手写内容不再依赖 PDF 文本搜索），再按评分点判分。

### 主要功能

- 作答 PDF 必选、参考答案 PDF 可选（缺省时 AI 自行解题判断）
- 每个答对的评分点在对应页面打一个勾，可选标注得分与红叉
- 每页后插入解析页：逐点标明得分、错误分析、正确思路与订正建议，公式由 KaTeX 渲染
- 输出批改后的 PDF 与纯文字总结评语（含系统计算的得分率）
- OpenAI 兼容接口自由配置，密钥仅存本机；内置不调用 API 的演示模式
- 支持用 API Key 查询可用模型列表；ECS 上提供账号密码登录的私密托管模式（密钥仅存服务器）