import { NextResponse } from 'next/server'
import { requireSeStaff } from '@/lib/sportsevents/auth'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/admin'
import {
  publishToFacebook,
  publishToInstagram,
  publicShareUrl,
} from '@/lib/sportsevents/content-automation/meta-publish'
import {
  detectMetaEnvAliases,
  metaEnvMissingError,
  missingMetaEnvKeys,
} from '@/lib/sportsevents/content-automation/meta-env'
import { siteOrigin } from '@/lib/sportsevents/content-automation/covers'
import { resolveCoverForSocial } from '@/lib/sportsevents/content-automation/generate-cover'
import {
  FACEBOOK_CAPTION_MAX,
  INSTAGRAM_CAPTION_MAX,
  buildSocialCaption,
} from '@/lib/sportsevents/content-automation/social-caption'
import {
  isContentDestination,
  type ContentDestination,
} from '@/lib/sportsevents/content-automation/types'
import {
  brandHashtags,
  isSocialBrand,
  type SocialBrand,
} from '@/lib/sportsevents/content-automation/social-brands'
import {
  isSocialHub,
  type SocialHub,
} from '@/lib/sportsevents/content-automation/social-hubs'

export const runtime = 'nodejs'
export const maxDuration = 90

/**
 * Publica um post existente no Instagram e/ou Facebook (opcional por plataforma).
 * Body: {
 *   slug | post_id,
 *   platforms?: ["instagram","facebook"],
 *   caption?,
 *   destination?: Marbella|Algarve|Barcelona (fallback de capa),
 *   brand?: BoostPadel|Padel One|SportsEvents (hashtags),
 *   hub?: SocialHub
 * }
 */
export async function POST(request: Request) {
  const auth = await requireSeStaff()
  if (auth.error || !auth.user) {
    return NextResponse.json(
      { error: auth.error || 'Não autenticado' },
      { status: auth.status || 401 }
    )
  }

  let body: {
    slug?: string
    post_id?: string
    site?: string
    caption?: string
    platforms?: Array<'instagram' | 'facebook'>
    destination?: string
    brand?: string
    hub?: string
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 })
  }

  const service = createServiceClient()
  const client = service || (await createClient())

  let query = client
    .from('posts')
    .select(
      'id, slug, title, excerpt, content, cover_image, meta_description, site'
    )
  if (body.post_id) query = query.eq('id', body.post_id)
  else if (body.slug) {
    query = query.eq('slug', String(body.slug).trim())
    if (body.site) query = query.eq('site', String(body.site).trim())
  } else {
    return NextResponse.json(
      { error: 'Indica slug ou post_id.' },
      { status: 400 }
    )
  }

  const { data: post, error } = await query.maybeSingle()
  if (error || !post) {
    return NextResponse.json(
      { error: error?.message || 'Post não encontrado.' },
      { status: 404 }
    )
  }

  const wantIg =
    !body.platforms?.length || body.platforms.includes('instagram')
  const wantFb =
    !body.platforms?.length || body.platforms.includes('facebook')

  if (!wantIg && !wantFb) {
    return NextResponse.json(
      { error: 'Selecciona pelo menos Instagram ou Facebook.' },
      { status: 400 }
    )
  }

  const destination: ContentDestination | null = isContentDestination(
    String(body.destination || '')
  )
    ? (body.destination as ContentDestination)
    : 'Algarve'

  const brand: SocialBrand =
    body.brand && isSocialBrand(body.brand) ? body.brand : 'SportsEvents'
  const hub: SocialHub =
    body.hub && isSocialHub(body.hub)
      ? body.hub
      : brand === 'SportsEvents'
        ? (destination as SocialHub)
        : 'General'

  const postSite = post.site === 'padel1' ? 'padel1' : 'se'
  const blogOrigin =
    postSite === 'padel1' ? 'https://padel1.app' : siteOrigin()
  const blogUrl = `${blogOrigin.replace(/\/$/, '')}/blog/${post.slug}`
  const shareUrl = publicShareUrl(blogUrl)

  const cover = await resolveCoverForSocial({
    coverImage: post.cover_image,
    destination,
    title: post.title,
    slug: post.slug,
    tryAi: true,
  })
  const imageUrl = cover.url

  // Se a capa veio de fallback e o post não tinha imagem, grava para próximas vezes
  if (cover.source !== 'article' && cover.source !== 'logo' && !post.cover_image) {
    await client
      .from('posts')
      .update({ cover_image: imageUrl, updated_at: new Date().toISOString() })
      .eq('id', post.id)
  }

  const hashtags = brandHashtags(brand, hub)
  const captionBase = {
    title: post.title,
    excerpt: post.excerpt,
    content: post.content,
    meta_description: post.meta_description,
    blogUrl: shareUrl,
    preferredCaption: body.caption,
    hashtags,
  }
  const igCaption = buildSocialCaption({
    ...captionBase,
    maxLength: INSTAGRAM_CAPTION_MAX,
  })
  const fbCaption = buildSocialCaption({
    ...captionBase,
    maxLength: FACEBOOK_CAPTION_MAX,
  })

  const missing = missingMetaEnvKeys({
    facebook: wantFb,
    instagram: wantIg,
  })

  if (missing.length) {
    const aliases = detectMetaEnvAliases()
    return NextResponse.json(
      {
        success: false,
        blog_post_url: shareUrl,
        instagram_published: false,
        facebook_published: false,
        cover_source: cover.source,
        image_url: imageUrl,
        missing,
        aliases_misnamed: aliases,
        errors: {
          config: metaEnvMissingError(missing, { aliases }),
        },
      },
      { status: 503 }
    )
  }

  let instagram_published = false
  let facebook_published = false
  let instagram_media_id: string | null = null
  let facebook_post_id: string | null = null
  let instagram_error: string | null = null
  let facebook_error: string | null = null

  if (wantIg) {
    try {
      const ig = await publishToInstagram({ imageUrl, caption: igCaption })
      instagram_published = true
      instagram_media_id = ig.mediaId
    } catch (e) {
      instagram_error =
        e instanceof Error ? e.message : 'Erro Instagram desconhecido'
    }
  }

  if (wantFb) {
    try {
      const fb = await publishToFacebook({
        message: fbCaption,
        link: shareUrl,
        imageUrl,
      })
      facebook_published = true
      facebook_post_id = fb.postId
    } catch (e) {
      facebook_error =
        e instanceof Error ? e.message : 'Erro Facebook desconhecido'
    }
  }

  const ok = instagram_published || facebook_published
  const bothOk =
    (!wantIg || instagram_published) && (!wantFb || facebook_published)

  return NextResponse.json(
    {
      success: ok,
      blog_post_url: shareUrl,
      slug: post.slug,
      image_url: imageUrl,
      cover_source: cover.source,
      brand,
      hub,
      instagram_published,
      facebook_published,
      instagram_media_id,
      facebook_post_id,
      errors: {
        instagram: instagram_error,
        facebook: facebook_error,
      },
    },
    { status: ok ? (bothOk ? 200 : 207) : 502 }
  )
}
