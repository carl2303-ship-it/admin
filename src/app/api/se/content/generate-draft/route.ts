import { NextResponse } from 'next/server'
import { requireSeStaff } from '@/lib/sportsevents/auth'
import { generateArticleContent } from '@/lib/sportsevents/content-automation/generate'
import { coverImageForDestination } from '@/lib/sportsevents/content-automation/covers'
import {
  isContentDestination,
  type ContentDestination,
} from '@/lib/sportsevents/content-automation/types'

export const runtime = 'nodejs'
export const maxDuration = 120

/**
 * Gera rascunho IA para o formulário do Blog SEO — NÃO grava no Supabase
 * nem publica nas redes. Carlos revê e publica à mão.
 *
 * Body: { topic, target_destination }
 */
export async function POST(request: Request) {
  const auth = await requireSeStaff()
  if (auth.error || !auth.user) {
    return NextResponse.json(
      { error: auth.error || 'Não autenticado' },
      { status: auth.status || 401 }
    )
  }

  let body: { topic?: string; target_destination?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 })
  }

  const topic = String(body.topic || '').trim()
  const destinationRaw = String(body.target_destination || '').trim()

  if (!topic) {
    return NextResponse.json({ error: 'topic é obrigatório.' }, { status: 400 })
  }
  if (!isContentDestination(destinationRaw)) {
    return NextResponse.json(
      {
        error:
          'target_destination inválido. Use: Marbella | Algarve | Barcelona',
      },
      { status: 400 }
    )
  }
  const destination: ContentDestination = destinationRaw

  try {
    const article = await generateArticleContent({ topic, destination })
    const cover_image = coverImageForDestination(destination)

    return NextResponse.json({
      success: true,
      draft: true,
      destination,
      title: article.title,
      slug: article.slug,
      excerpt: article.excerpt,
      content: article.content,
      meta_title: article.meta_title,
      meta_description: article.meta_description,
      social_caption: article.social_caption,
      category: article.category,
      cover_image,
      cover_source: 'destination',
    })
  } catch (e) {
    return NextResponse.json(
      {
        success: false,
        error: e instanceof Error ? e.message : 'Falha na geração IA',
      },
      { status: 502 }
    )
  }
}
