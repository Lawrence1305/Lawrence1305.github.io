import { z, defineCollection } from 'astro:content';

const blogSchema = z.object({
  title: z.string(),
  description: z.string(),
  pubDate: z.coerce.date(),
  updatedDate: z.coerce.date().optional(),
  heroImage: z.string().optional(),
  badge: z.string().optional(),
  tags: z.array(z.string()).optional(),
  /** true 时不进入列表与 RSS，只在 build 时生成占位说明 */
  draft: z.boolean().default(false),
});

const projectSchema = z.object({
  title: z.string(),
  description: z.string(),
  techStack: z.array(z.string()).optional(),
  demoUrl: z.string().optional(),
  repoUrl: z.string().optional(),
  heroImage: z.string().optional(),
  date: z.coerce.date(),
  featured: z.boolean().default(false),
  /** 详情页顶部的关键数字条；整页只有一项允许 accent（香槟金） */
  metrics: z
    .array(
      z.object({
        label: z.string(),
        value: z.string(),
        note: z.string().optional(),
        accent: z.boolean().optional(),
      }),
    )
    .optional(),
  /** 详情页的界面截图集（src 为 public/ 下的绝对路径） */
  gallery: z
    .array(z.object({ src: z.string(), caption: z.string(), alt: z.string().optional() }))
    .optional(),
});

export type BlogSchema = z.infer<typeof blogSchema>;
export type ProjectSchema = z.infer<typeof projectSchema>;

const blogCollection = defineCollection({ schema: blogSchema });
const projectCollection = defineCollection({ schema: projectSchema });

export const collections = {
  blog: blogCollection,
  projects: projectCollection,
};
