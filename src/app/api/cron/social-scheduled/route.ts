import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import {
  publishToFacebook,
  publishToInstagram,
  publicShareUrl,
} from '@/lib/sportsevents/content-automation/meta-publish'
import {
  getMetaEnv,
  metaEnvMissingError,
} from '@/lib/sportsevents/content-automation/meta-env'
import {
  brandPublicLink,
  type SocialBrand,
} from '@/lib/sportsevents/content-automation/social-brands'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

function authorize(req: Request): boolean {
  const secret =
    process.env.SOCIAL_SCHEDULE_CRON_SECRET ||
    process.env.SAAS_RENEWAL_CRON_SECRET ||
    process.env.CRON_SECRET
  if (!secret) {
    return process.env.NODE_ENV !== 'production'
  }
  const header = req.headers.get('authorization') || ''
  const bearer = header.startsWith('Bearer ') ? header.slice(7) : ''
  const query = new URL(req.url).searchParams.get('secret') || ''
  return bearer === secret || query === secret
}

type DuePost = {
  id: string
  slogan: string
  caption: string
  brand: SocialBrand | string | null
  image_url: string
}

/**
 * Publica posts com status=scheduled e scheduled_at <= now().
 * Auth: Bearer SOCIAL_SCHEDULE_CRON_SECRET | SAAS_RENEWAL_CRON_SECRET | CRON_SECRET
 */
export async function POST(req: Request) {
  if (!authorize(req)) {
    return NextResponse.json({ ok: false, error: 'Não autorizado' }, { status: 401 })
  }

  const service = createServiceClient()
  const client = service || (await createClient())

  const { data: due, error } = await client
    .from('social_posts')
    .select('id, slogan, caption, brand, image_url')
    .eq('status', 'scheduled')
    .lte('scheduled_at', new Date().toISOString())
    .order('scheduled_at', { ascending: true })
    .limit(10)

  if (error) {
    return NextResponse.json(
      { ok: false, error: error.message, migration_needed: true },
      { status: 500 }
    )
  }

  const posts = (due || []) as DuePost[]
  if (!posts.length) {
    return NextResponse.json({ ok: true, published: 0, skipped: 0 })
  }

  const meta = getMetaEnv()
  if (!meta.META_PAGE_ACCESS_TOKEN) {
    return NextResponse.json(
      {
        ok: false,
        error: metaEnvMissingError(['META_PAGE_ACCESS_TOKEN']),
        missing: ['META_PAGE_ACCESS_TOKEN'],
        due: posts.length,
      },
      { status: 503 }
    )
  }

  let published = 0
  let failed = 0
  const results: Array<{ id: string; ok: boolean; error?: string }> = []

  for (const post of posts) {
    const imageUrl = publicShareUrl(post.image_url)
    const caption = post.caption
    const brand = (post.brand || 'SportsEvents') as SocialBrand
    const errors: Record<string, string> = {}
    let instagram_published = false
    let facebook_published = false
    let instagram_media_id: string | null = null
    let facebook_post_id: string | null = null

    if (meta.INSTAGRAM_BUSINESS_ACCOUNT_ID) {
      try {
        const ig = await publishToInstagram({ imageUrl, caption })
        instagram_published = true
        instagram_media_id = ig.mediaId
      } catch (e) {
        errors.instagram =
          e instanceof Error ? e.message : 'Erro Instagram'
      }
    }

    if (meta.META_PAGE_ID) {
      try {
        const fb = await publishToFacebook({
          message: caption,
          link: brandPublicLink(brand),
          imageUrl,
        })
        facebook_published = true
        facebook_post_id = fb.postId
      } catch (e) {
        errors.facebook =
          e instanceof Error ? e.message : 'Erro Facebook'
      }
    }

    const ok = instagram_published || facebook_published
    const { error: updError } = await client
      .from('social_posts')
      .update({
        status: ok ? 'published' : 'scheduled',
        instagram_published,
        facebook_published,
        instagram_media_id,
        facebook_post_id,
        errors: Object.keys(errors).length ? errors : null,
      })
      .eq('id', post.id)

    if (ok && !updError) {
      published += 1
      results.push({ id: post.id, ok: true })
    } else {
      failed += 1
      results.push({
        id: post.id,
        ok: false,
        error: updError?.message || Object.values(errors).join(' | ') || 'falhou',
      })
    }
  }

  return NextResponse.json({
    ok: failed === 0,
    published,
    failed,
    results,
  })
}

export async function GET(req: Request) {
  return POST(req)
}
