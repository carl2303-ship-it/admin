import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/admin'
import {
  coverImageForDestination,
  siteOrigin,
} from '@/lib/sportsevents/content-automation/covers'
import type { ContentDestination } from '@/lib/sportsevents/content-automation/types'

export type CoverResolveResult = {
  url: string
  source: 'article' | 'ai' | 'destination' | 'logo'
}

function publicHttps(url: string): string | null {
  const raw = String(url || '').trim()
  if (!raw) return null
  try {
    const u = new URL(raw)
    if (u.protocol !== 'https:') return null
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') {
      return `${siteOrigin()}${u.pathname}${u.search}`
    }
    return u.toString()
  } catch {
    return null
  }
}

async function uploadCoverBytes(opts: {
  bytes: Buffer
  mimeType: string
  slug?: string
}): Promise<string | null> {
  const service = createServiceClient()
  const client = service || (await createClient())
  const ext = opts.mimeType.includes('png')
    ? 'png'
    : opts.mimeType.includes('webp')
      ? 'webp'
      : 'jpg'
  const path = `blog/${(opts.slug || 'ai-cover').slice(0, 80)}/ai-cover-${Date.now()}.${ext}`

  let bucket = 'media-assets'
  let { error } = await client.storage.from(bucket).upload(path, opts.bytes, {
    contentType: opts.mimeType,
    upsert: true,
    cacheControl: '31536000',
  })
  if (error && /bucket|not found|does not exist/i.test(error.message)) {
    bucket = 'blog-assets'
    ;({ error } = await client.storage.from(bucket).upload(path, opts.bytes, {
      contentType: opts.mimeType,
      upsert: true,
      cacheControl: '31536000',
    }))
  }
  if (error) return null
  const { data } = client.storage.from(bucket).getPublicUrl(path)
  return publicHttps(data.publicUrl)
}

/**
 * Tenta capa com Gemini (Netlify AI Gateway). Falha silenciosa → null.
 */
export async function tryGenerateAiCover(opts: {
  title: string
  destination: ContentDestination
  topic?: string
  slug?: string
}): Promise<string | null> {
  try {
    const { GoogleGenAI } = await import('@google/genai')
    const ai = new GoogleGenAI({})
    const model =
      process.env.CONTENT_COVER_MODEL ||
      process.env.GEMINI_IMAGE_MODEL ||
      'gemini-2.5-flash-image'

    const prompt = `Create a photorealistic horizontal cover photo for a padel travel / training camp blog article.
Destination hub: ${opts.destination}.
Article title: ${opts.title}.
${opts.topic ? `Topic: ${opts.topic}.` : ''}
Show outdoor padel courts or Iberian coastal atmosphere, premium sports editorial style, no text, no logos, no watermarks, 16:9 framing.`

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
    })

    const parts = response.candidates?.[0]?.content?.parts || []
    const imagePart = parts.find(
      (p: { inlineData?: { data?: string; mimeType?: string } }) =>
        p.inlineData?.data
    )
    const inline = imagePart?.inlineData
    if (!inline?.data) return null

    const bytes = Buffer.from(inline.data, 'base64')
    const mimeType = inline.mimeType || 'image/png'
    return await uploadCoverBytes({
      bytes,
      mimeType,
      slug: opts.slug || opts.destination.toLowerCase(),
    })
  } catch {
    return null
  }
}

/**
 * Imagem para Instagram Graph API: artigo → AI (opcional) → hub destino → logo.
 * Nunca devolve vazio se destination for válido.
 */
export async function resolveCoverForSocial(opts: {
  coverImage?: string | null
  destination?: ContentDestination | null
  title?: string
  topic?: string
  slug?: string
  /** Tentar Gemini se o artigo não tiver capa. Default true. */
  tryAi?: boolean
}): Promise<CoverResolveResult> {
  const fromArticle = publicHttps(opts.coverImage || '')
  if (fromArticle) {
    return { url: fromArticle, source: 'article' }
  }

  const destination = opts.destination || null
  if (opts.tryAi !== false && destination && opts.title?.trim()) {
    const ai = await tryGenerateAiCover({
      title: opts.title.trim(),
      destination,
      topic: opts.topic,
      slug: opts.slug,
    })
    if (ai) return { url: ai, source: 'ai' }
  }

  if (destination) {
    const dest = publicHttps(coverImageForDestination(destination))
    if (dest) return { url: dest, source: 'destination' }
  }

  const logo =
    publicHttps(`${siteOrigin()}/brand/logo.png`) ||
    'https://sportsevents.app/brand/logo.png'
  return { url: logo, source: 'logo' }
}
