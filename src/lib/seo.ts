import { SITE } from '../config/site';

export interface HeadInput {
  title?: string;
  description?: string;
  image?: string;
  ogType?: 'website' | 'article';
  /** 当前页面路径，例如 /blog/foo */
  pathname?: string;
}

export interface HeadMeta {
  title: string;
  description: string;
  ogType: 'website' | 'article';
  image?: string;
  url: string;
  siteName: string;
  lang: string;
}

/** 把页面传入的零散 head 参数规范化成一份可直接渲染的元数据。 */
export function buildMeta(input: HeadInput = {}): HeadMeta {
  return {
    title: input.title ?? SITE.title,
    description: input.description ?? SITE.description,
    ogType: input.ogType ?? 'website',
    image: input.image ? absUrl(input.image) : undefined,
    url: absUrl(input.pathname ?? '/'),
    siteName: SITE.author,
    lang: SITE.lang,
  };
}

function absUrl(href: string) {
  if (/^https?:\/\//.test(href)) return href;
  return `${SITE.url}${href.startsWith('/') ? '' : '/'}${href}`;
}
