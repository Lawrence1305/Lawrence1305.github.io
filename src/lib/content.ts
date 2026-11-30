import { getCollection } from 'astro:content';

/** 博客列表分页大小（getStaticPaths 与页面渲染共用）。 */
export const POSTS_PER_PAGE = 6;

/**
 * 内容集合的统一读取入口：草稿过滤 + 排序只在这里做一次，
 * 页面（首页 / 列表 / RSS）不再各写一遍。
 */
export async function getPublishedPosts() {
  const posts = await getCollection('blog');
  return posts
    .filter((post) => !post.data.draft)
    .sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}

export async function getProjects(options: { featuredOnly?: boolean } = {}) {
  const projects = await getCollection('projects');
  const list = options.featuredOnly ? projects.filter((p) => p.data.featured) : projects;
  return list.sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
}
