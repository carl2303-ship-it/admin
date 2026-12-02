import OpenAI from 'openai'
import {
  brandHashtags,
  brandPromptProfile,
  type SocialBrand,
} from '@/lib/sportsevents/content-automation/social-brands'
import type { SocialHub } from '@/lib/sportsevents/content-automation/social-hubs'

function parseJsonLoose(raw: string): unknown {
  const trimmed = raw.trim()
  try {
    return JSON.parse(trimmed)
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/)
    if (!match) throw new Error('Resposta da IA não contém JSON válido.')
    return JSON.parse(match[0])
  }
}

export type GeneratedSocialCopy = {
  slogan: string
  extra: string
}

export async function generateSocialCopy(opts: {
  topic: string
  brand: SocialBrand
  hub: SocialHub
}): Promise<GeneratedSocialCopy> {
  // Netlify AI Gateway injecta OPENAI_API_KEY + OPENAI_BASE_URL no runtime.
  const apiKey =
    process.env.OPENAI_API_KEY || process.env.NETLIFY_AI_GATEWAY_KEY
  if (!apiKey) {
    throw new Error(
      'AI Gateway / OpenAI não configurada. No Netlify do hub: Site configuration → AI → Enable AI Features (e redeploy). Variáveis injectadas: OPENAI_API_KEY, OPENAI_BASE_URL.'
    )
  }

  const baseURL =
    process.env.OPENAI_BASE_URL ||
    process.env.NETLIFY_AI_GATEWAY_BASE_URL ||
    undefined

  const openai = new OpenAI({
    apiKey,
    ...(baseURL ? { baseURL } : {}),
  })

  const model =
    process.env.SOCIAL_OPENAI_MODEL ||
    process.env.CONTENT_OPENAI_MODEL ||
    process.env.OPENAI_CONTENT_MODEL ||
    'gpt-4o-mini'

  const profile = brandPromptProfile(opts.brand)
  const suggestedTags = brandHashtags(opts.brand, opts.hub)
  const destinationLine =
    opts.brand === 'SportsEvents'
      ? `Destination hub: ${opts.hub}`
      : 'No destination hub (brand-level post).'

  const completion = await openai.chat.completions.create({
    model,
    temperature: 0.75,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: `You write short social posts (Instagram / Facebook) for ${profile.displayName}.

${profile.systemTone}
${profile.languageHint}
${profile.ctaHint}

Return ONLY valid JSON:
- slogan (string): main post text — punchy, 1–4 short paragraphs or rhythmic lines; max ~900 characters; 0–2 emojis max; NO hashtags in slogan
- extra (string): supporting line OR relevant hashtags (space-separated). Prefer hashtags aligned with the brand. You may combine a short support line + hashtags separated by a blank line.

Do not wrap JSON in markdown fences.`,
      },
      {
        role: 'user',
        content: `Brand: ${opts.brand}
${destinationLine}
Topic / briefing:
${opts.topic}

Suggested hashtag baseline (adapt, do not copy blindly):
${suggestedTags}`,
      },
    ],
  })

  const raw = completion.choices[0]?.message?.content
  if (!raw) throw new Error('IA não devolveu conteúdo.')

  const parsed = parseJsonLoose(raw)
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('JSON da IA inválido.')
  }

  const data = parsed as Record<string, unknown>
  const slogan = String(data.slogan || '').trim()
  let extra = String(data.extra || '').trim()
  if (!slogan) throw new Error('IA não devolveu slogan.')

  // Se a IA não deu hashtags no extra, acrescenta baseline
  if (!/#\w/.test(extra)) {
    extra = extra
      ? `${extra}\n\n${suggestedTags}`
      : suggestedTags
  }

  return { slogan, extra }
}
