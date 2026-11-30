/**
 * 站点单一事实源：文案、导航、学科、资历都从这里取。
 * 页面只负责排版，不再内嵌业务文案。
 */

export const SITE = {
  author: 'Lawrence',
  title: 'Lawrence — AP/A-Level数学物理教师',
  description: 'AP与A-Level数学物理专业辅导，同时热衷于用代码构建教育工具。',
  url: 'https://ylawrence.top',
  lang: 'zh-CN',
  email: 'ylawrence801@outlook.com',
  github: 'https://github.com/Lawrence1305',
} as const;

export interface NavItem {
  href: string;
  label: string;
}

export const NAV: NavItem[] = [
  { href: '/', label: '首页' },
  { href: '/about', label: '关于我' },
  { href: '/cv', label: '简历' },
  { href: '/blog', label: '博客' },
  { href: '/projects', label: '项目' },
  { href: '/exams', label: '考试时间表' },
  { href: '/contact', label: '联系方式' },
];

export interface Subject {
  title: string;
  description: string;
  formula: string;
  scope: string;
}

export const SUBJECTS: Subject[] = [
  {
    title: 'AP 物理',
    scope: 'Physics 1 · 2 · C: Mechanics · C: E&M',
    description: '专注 AP Physics 1、2 和 C（Mechanics、E&M）课程辅导，帮助学生掌握物理核心概念和解题技巧。',
    formula: 'F = ma',
  },
  {
    title: 'AP 数学',
    scope: 'Calculus AB · BC · Statistics',
    description: '提供 AP Calculus AB/BC 和 AP Statistics 专业指导，通过系统化方法提高学生的数学思维。',
    formula: '∫ f(x) dx',
  },
  {
    title: 'A-Level 物理',
    scope: 'Cambridge · OxfordAQA · Edexcel',
    description: '全面覆盖 A-Level 物理课程，着重培养学生的实验技能和理论应用能力。',
    formula: 'E = hf',
  },
  {
    title: 'A-Level 数学',
    scope: 'Mathematics · Further Mathematics',
    description: '针对 A-Level 数学与 Further Mathematics 提供深入辅导，为学生未来的学术发展打下坚实基础。',
    formula: 'e^{iπ} + 1 = 0',
  },
];

export const HIGHLIGHTS: string[] = [
  '多年国际考试辅导经验，熟悉 AP 和 A-Level 考试要求和评分标准',
  '个性化教学方案，根据学生的学习风格和需求调整教学策略',
  '强调概念理解与应用，而非单纯的题海战术',
  '提供详细的学习资料和练习题，帮助学生巩固所学知识',
];

export const CREDENTIALS: string[] = [
  '美国加利福尼亚大学圣芭芭拉分校物理学学士',
  'OSSD 项目 CT 认证',
  'OxfordAQA 培训认证',
  '高级中学教师资格',
];

export const CURRICULA = ['AP', 'A-Level', 'IGCSE', 'SAT', 'ACT', 'AST', 'OSSD', 'Leaving Cert'];

export const PHILOSOPHY: string[] = [
  '作为一名资深的数学和物理教师，专注于提供主流的 AP 和 A-Level 课程辅导；同时也涉猎其他体系的数理内容，包含 SAT、ACT、AST、OSSD、Leaving Cert 等。',
  '我拥有数学和物理学背景，并且在国际教育领域有多年的教学经验。我相信每个学生都有自己独特的学习方式，我的目标是帮助他们找到最适合自己的学习路径。通过与来自不同背景的学生合作，我开发了一套有效的教学方法，帮助学生不仅能应对考试，更能真正理解和应用所学知识。',
];

export const PHILOSOPHY_NOTES: string[] = [
  '我相信数学和物理不应该只是抽象的概念和公式，而应该是解决实际问题的工具。我的课程注重培养学生的批判性思维和问题解决能力，帮助他们建立对学科的信心和热情。',
  '无论是解决复杂的微积分问题，还是理解量子物理的基本原理，我都致力于让学习过程变得清晰、有条理且引人入胜。',
];

export interface Testimonial {
  quote: string;
  author: string;
}

export const TESTIMONIALS: Testimonial[] = [
  {
    quote:
      'Lawrence 老师的教学方法让我对物理有了全新的理解。通过他的辅导，我在 AP 物理 C 考试中获得了满分。',
    author: '张同学，现就读于 MIT',
  },
  {
    quote:
      '数学一直是我的弱项，但 Lawrence 老师的耐心指导让我建立了信心，最终在 A-Level 数学考试中获得了 A*。',
    author: '李同学，现就读于剑桥大学',
  },
];

/** 首页 Hero 的三条硬事实，全部从既有内容/数据推导，不编造数字。 */
export const HERO_POINTS: string[] = [
  '数理双科 · 教学与教研并重',
  '三大考局时间表 · 一键导出个人 Excel',
  '自建教育工具 · 把备课流程工程化',
];

export const TRANSITION_API = true;
export const GENERATE_SLUG_FROM_TITLE = true;
