import rss from '@astrojs/rss';
import { SITE } from '../config/site';
import { getPublishedPosts } from '../lib/content';

export async function GET(context) {
  const posts = await getPublishedPosts();
  return rss({
    title: SITE.title,
    description: SITE.description,
    site: context.site,
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.pubDate,
      author: SITE.author,
      categories: post.data.tags ?? [],
      link: `/blog/${post.slug}/`,
    })),
  });
}
