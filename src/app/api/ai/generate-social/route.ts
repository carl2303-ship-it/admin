import { NextResponse } from 'next/server'
import { requireSeStaff } from '@/lib/sportsevents/auth'
import { generateSocialCopy } from '@/lib/sportsevents/content-automation/generate-social'
import {
  hubForBrand,
  isSocialBrand,
  type SocialBrand,
} from '@/lib/sportsevents/content-automation/social-brands'

export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * Gera slogan + extra (hashtags) para posts só-redes.
 * Body: { topic, brand?, hub? }
 * Reutiliza OpenAI / Netlify AI Gateway (OPENAI_API_KEY + OPENAI_BASE_URL).
 */
export async function POST(request: Request) {
  const auth = await requireSeStaff()
  if (auth.error || !auth.user) {
    return NextResponse.json(
      { error: auth.error || 'Não autenticado' },
      { status: auth.status || 401 }
    )
  }

  let body: { topic?: string; brand?: string; hub?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 })
  }

  const topic = String(body.topic || '').trim()
  if (!topic) {
    return NextResponse.json(
      { error: 'Tópico / briefing obrigatório.' },
      { status: 400 }
    )
  }

  const brand: SocialBrand =
    body.brand && isSocialBrand(body.brand) ? body.brand : 'SportsEvents'
  const hub = hubForBrand(brand, body.hub)

  try {
    const copy = await generateSocialCopy({ topic, brand, hub })
    return NextResponse.json({
      slogan: copy.slogan,
      extra: copy.extra,
      brand,
      hub,
    })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Erro ao gerar texto'
    const status = /não configurada|API key|AI Gateway/i.test(message)
      ? 503
      : 500
    return NextResponse.json({ error: message }, { status })
  }
}
