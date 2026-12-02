import { NextResponse } from 'next/server'
import { requireSeStaff } from '@/lib/sportsevents/auth'
import { generateArticleContent } from '@/lib/sportsevents/content-automation/generate'
import { saveGeneratedPost } from '@/lib/sportsevents/content-automation/save-post'
import { publishSocialBundle } from '@/lib/sportsevents/content-automation/meta-publish'
import {
  FACEBOOK_CAPTION_MAX,
  INSTAGRAM_CAPTION_MAX,
  buildSocialCaption,
} from '@/lib/sportsevents/content-automation/social-caption'
import { siteOrigin } from '@/lib/sportsevents/content-automation/covers'
import { resolveCoverForSocial } from '@/lib/sportsevents/content-automation/generate-cover'
import {
  isContentDestination,
  type GenerateAndPublishInput,
  type GenerateAndPublishResult,
} from '@/lib/sportsevents/content-automation/types'

export const runtime = 'nodejs'
export const maxDuration = 120

async function authorize(request: Request) {
  const secret = process.env.CONTENT_API_SECRET?.trim()
  const header =
    request.headers.get('authorization') ||
    request.headers.get('x-content-secret') ||
    ''

  if (secret) {
    const bearer = header.startsWith('Bearer ')
      ? header.slice(7).trim()
      : header.trim()
    if (bearer && bearer === secret) {
      return { ok: true as const }
    }
  }

  const auth = await requireSeStaff()
  if (auth.error || !auth.user) {
    return {
      ok: false as const,
      status: auth.status || 401,
      error: auth.error || 'Não autenticado',
    }
  }
  return { ok: true as const }
}

export async function POST(request: Request) {
  const gate = await authorize(request)
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status })
  }

  let body: GenerateAndPublishInput
  try {
    body = (await request.json()) as GenerateAndPublishInput
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 })
  }

  const topic = String(body.topic || '').trim()
  const destination = String(body.target_destination || '').trim()
  // Legado: por omissão NÃO publica redes (Carlos revê no formulário).
  const autoPublish = Boolean(body.auto_publish_social)
  const saveToBlog = body.save_to_blog !== false

  if (!topic) {
    return NextResponse.json({ error: 'topic é obrigatório.' }, { status: 400 })
  }
  if (!isContentDestination(destination)) {
    return NextResponse.json(
      {
        error:
          'target_destination inválido. Use: Marbella | Algarve | Barcelona',
      },
      { status: 400 }
    )
  }

  const result: GenerateAndPublishResult = {
    success: false,
    instagram_published: false,
    facebook_published: false,
    errors: {},
  }

  let article
  try {
    article = await generateArticleContent({
      topic,
      destination,
    })
  } catch (e) {
    result.errors!.generation =
      e instanceof Error ? e.message : 'Falha na geração IA'
    return NextResponse.json(result, { status: 502 })
  }

  result.social_caption = article.social_caption

  if (!saveToBlog) {
    result.success = true
    result.slug = article.slug
    return NextResponse.json({
      ...result,
      draft: true,
      title: article.title,
      excerpt: article.excerpt,
      content: article.content,
      meta_title: article.meta_title,
      meta_description: article.meta_description,
      category: article.category,
    })
  }

  let saved
  try {
    saved = await saveGeneratedPost({
      article,
      destination,
    })
  } catch (e) {
    result.errors!.blog =
      e instanceof Error ? e.message : 'Falha ao gravar no Supabase'
    return NextResponse.json(result, { status: 500 })
  }

  const origin = siteOrigin()
  const blogUrl = `${origin}/blog/${saved.slug}`
  result.blog_post_id = saved.id
  result.blog_post_url = blogUrl
  result.slug = saved.slug

  if (autoPublish) {
    const missing: string[] = []
    if (!process.env.META_PAGE_ACCESS_TOKEN?.trim()) {
      missing.push('META_PAGE_ACCESS_TOKEN')
    }
    if (!process.env.META_PAGE_ID?.trim()) missing.push('META_PAGE_ID')
    if (!process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID?.trim()) {
      missing.push('INSTAGRAM_BUSINESS_ACCOUNT_ID')
    }
    if (missing.length) {
      const where =
        process.env.NODE_ENV === 'development'
          ? 'no .env.local (reinicia o next dev)'
          : 'no Netlify Environment variables'
      result.errors!.instagram = `Env em falta ${where}: ${missing.join(', ')}`
      result.errors!.facebook = `Env em falta ${where}: ${missing.join(', ')}`
      result.success = true
      return NextResponse.json(result, { status: 207 })
    }

    const cover = await resolveCoverForSocial({
      coverImage: saved.cover_image,
      destination,
      title: article.title,
      topic,
      slug: saved.slug,
      tryAi: true,
    })

    const captionBase = {
      title: article.title,
      excerpt: article.excerpt,
      content: article.content,
      meta_description: article.meta_description,
      blogUrl,
      preferredCaption: article.social_caption,
    }
    const socialCaption = buildSocialCaption({
      ...captionBase,
      maxLength: INSTAGRAM_CAPTION_MAX,
    })
    const facebookCaption = buildSocialCaption({
      ...captionBase,
      maxLength: FACEBOOK_CAPTION_MAX,
    })
    result.social_caption = socialCaption

    const social = await publishSocialBundle({
      caption: socialCaption,
      facebookCaption,
      imageUrl: cover.url,
      blogUrl,
    })

    result.instagram_published = social.instagram_published
    result.facebook_published = social.facebook_published
    if (social.instagram_error) result.errors!.instagram = social.instagram_error
    if (social.facebook_error) result.errors!.facebook = social.facebook_error
  }

  result.success = true
  const partialSocialFail =
    autoPublish &&
    (!result.instagram_published || !result.facebook_published)

  return NextResponse.json(result, {
    status: partialSocialFail ? 207 : 200,
  })
}
