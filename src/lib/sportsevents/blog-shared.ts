export const BLOG_CATEGORIES = [
  'Destinations',
  'Guides',
  'Coaching',
  'Case Studies',
] as const

export type BlogCategory = (typeof BLOG_CATEGORIES)[number]

/** HUB-162 / HUB-161: destino público do artigo (mesmo DB SE). */
export const BLOG_SITES = ['se', 'padel1'] as const

export type BlogSite = (typeof BLOG_SITES)[number]

export const BLOG_SITE_LABELS: Record<BlogSite, string> = {
  se: 'sportsevents.app',
  padel1: 'padel1.app',
}

export const BLOG_SITE_ORIGINS: Record<BlogSite, string> = {
  se: 'https://sportsevents.app',
  padel1: 'https://padel1.app',
}

export type BlogPost = {
  id: string
  title: string
  slug: string
  excerpt: string
  content: string
  cover_image: string | null
  category: BlogCategory
  site: BlogSite
  meta_title: string | null
  meta_description: string | null
  published_at: string
  author_name: string
}

export type BlogPostListItem = Omit<BlogPost, 'content'>

export function isBlogCategory(
  value: string | null | undefined
): value is BlogCategory {
  return BLOG_CATEGORIES.includes(value as BlogCategory)
}

export function isBlogSite(value: string | null | undefined): value is BlogSite {
  return BLOG_SITES.includes(value as BlogSite)
}

export function blogPublicUrl(site: BlogSite, slug: string): string {
  const origin = BLOG_SITE_ORIGINS[site]
  return `${origin}/blog/${slug}`
}

export function formatPostDate(iso: string, locale = 'en-GB'): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date(iso))
  } catch {
    return iso.slice(0, 10)
  }
}

export function absoluteUrl(origin: string, path: string): string {
  if (path.startsWith('http')) return path
  return `${origin}${path.startsWith('/') ? path : `/${path}`}`
}
