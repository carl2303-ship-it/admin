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
  buildSloganCaption,
} from '@/lib/sportsevents/content-automation/social-hubs'
import { INSTAGRAM_CAPTION_MAX } from '@/lib/sportsevents/content-automation/social-caption'
import {
  hubForBrand,
  isSocialBrand,
  type SocialBrand,
  type SocialPostStatus,
} from '@/lib/sportsevents/content-automation/social-brands'

export const runtime = 'nodejs'
export const maxDuration = 60

const POST_SELECT =
  'id, slogan, caption, hub, brand, status, scheduled_at, image_url, asset_id, instagram_published, facebook_published, instagram_media_id, facebook_post_id, errors, created_at'

export async function GET() {
  const auth = await requireSeStaff()
  if (auth.error || !auth.user) {
    return NextResponse.json(
      { error: auth.error || 'Não autenticado' },
      { status: auth.status || 401 }
    )
  }

  const service = createServiceClient()
  const client = service || (await createClient())

  const { data, error } = await client
    .from('social_posts')
    .select(POST_SELECT)
    .order('created_at', { ascending: false })
    .limit(50)

  if (error) {
    // Fallback se migration brand/status ainda não aplicada
    const { data: legacy, error: legacyError } = await client
      .from('social_posts')
      .select(
        'id, slogan, caption, hub, image_url, asset_id, instagram_published, facebook_published, instagram_media_id, facebook_post_id, errors, created_at'
      )
      .order('created_at', { ascending: false })
      .limit(50)
    if (legacyError) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    return NextResponse.json({
      posts: (legacy || []).map((p) => ({
        ...p,
        brand: 'SportsEvents',
        status: p.instagram_published || p.facebook_published
          ? 'published'
          : 'draft',
        scheduled_at: null,
      })),
      migration_needed: true,
    })
  }
  return NextResponse.json({ posts: data || [] })
}

/**
 * Cria post só-redes (sem blog).
 * Body: {
 *   slogan, hub?, brand?, image_url, asset_id?, extra?,
 *   platforms?: ['instagram','facebook'],
 *   scheduled_at?: ISO string,
 *   mode?: 'publish' | 'schedule' | 'draft'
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
    slogan?: string
    extra?: string
    hub?: string
    brand?: string
    image_url?: string
    asset_id?: string
    platforms?: Array<'instagram' | 'facebook'>
    scheduled_at?: string | null
    mode?: 'publish' | 'schedule' | 'draft'
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 })
  }

  const slogan = String(body.slogan || '').trim()
  let imageUrl = String(body.image_url || '').trim()
  const brand: SocialBrand =
    body.brand && isSocialBrand(body.brand) ? body.brand : 'SportsEvents'
  const hub = hubForBrand(brand, body.hub)

  if (!slogan) {
    return NextResponse.json({ error: 'Slogan obrigatório.' }, { status: 400 })
  }

  const service = createServiceClient()
  const client = service || (await createClient())

  if (!imageUrl && body.asset_id) {
    const { data: asset } = await client
      .from('social_assets')
      .select('image_url')
      .eq('id', body.asset_id)
      .maybeSingle()
    imageUrl = String(asset?.image_url || '').trim()
  }

  if (!imageUrl || !/^https:\/\//i.test(imageUrl)) {
    return NextResponse.json(
      { error: 'Imagem HTTPS obrigatória (upload ou biblioteca).' },
      { status: 400 }
    )
  }

  imageUrl = publicShareUrl(imageUrl)

  const wantIg =
    !body.platforms?.length || body.platforms.includes('instagram')
  const wantFb =
    !body.platforms?.length || body.platforms.includes('facebook')

  const scheduledRaw = body.scheduled_at
    ? String(body.scheduled_at).trim()
    : ''
  const scheduledAt = scheduledRaw ? new Date(scheduledRaw) : null
  const scheduleValid =
    scheduledAt && !Number.isNaN(scheduledAt.getTime())

  let mode = body.mode
  if (!mode) {
    if (scheduleValid && scheduledAt!.getTime() > Date.now() + 30_000) {
      mode = 'schedule'
    } else {
      mode = 'publish'
    }
  }

  const caption = buildSloganCaption({
    slogan,
    hub,
    extra: body.extra,
    maxLength: INSTAGRAM_CAPTION_MAX,
  })

  if (mode === 'draft' || mode === 'schedule') {
    if (mode === 'schedule' && (!scheduleValid || scheduledAt!.getTime() <= Date.now())) {
      return NextResponse.json(
        { error: 'Data/hora de agendamento inválida ou no passado.' },
        { status: 400 }
      )
    }

    const status: SocialPostStatus =
      mode === 'draft' ? 'draft' : 'scheduled'

    const insertPayload: Record<string, unknown> = {
      slogan,
      caption,
      hub,
      brand,
      status,
      scheduled_at: mode === 'schedule' ? scheduledAt!.toISOString() : null,
      image_url: imageUrl,
      asset_id: body.asset_id || null,
      instagram_published: false,
      facebook_published: false,
      instagram_media_id: null,
      facebook_post_id: null,
      errors: null,
      created_by: auth.user.id,
    }

    const { data: saved, error: saveError } = await client
      .from('social_posts')
      .insert(insertPayload)
      .select(POST_SELECT)
      .single()

    if (saveError) {
      return NextResponse.json(
        {
          error:
            saveError.message.includes('brand') ||
            saveError.message.includes('status') ||
            saveError.message.includes('scheduled_at')
              ? `Migration em falta na BD: ${saveError.message}. Corre o SQL em docs/hub-119-social-brand-schedule.sql no Supabase SE.`
              : saveError.message,
        },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      post: saved,
      status,
      instagram_published: false,
      facebook_published: false,
    })
  }

  // mode === publish
  const missing: string[] = []
  if (!process.env.META_PAGE_ACCESS_TOKEN?.trim()) {
    missing.push('META_PAGE_ACCESS_TOKEN')
  }
  if (wantFb && !process.env.META_PAGE_ID?.trim()) missing.push('META_PAGE_ID')
  if (wantIg && !process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID?.trim()) {
    missing.push('INSTAGRAM_BUSINESS_ACCOUNT_ID')
  }
  if (missing.length) {
    return NextResponse.json(
      {
        error: `Faltam env Meta: ${missing.join(', ')}`,
        missing,
      },
      { status: 503 }
    )
  }

  let instagram_published = false
  let facebook_published = false
  let instagram_media_id: string | null = null
  let facebook_post_id: string | null = null
  const errors: Record<string, string> = {}

  if (wantIg) {
    try {
      const ig = await publishToInstagram({ imageUrl, caption })
      instagram_published = true
      instagram_media_id = ig.mediaId
    } catch (e) {
      errors.instagram =
        e instanceof Error ? e.message : 'Erro Instagram desconhecido'
    }
  }

  if (wantFb) {
    try {
      const fb = await publishToFacebook({
        message: caption,
        link:
          brand === 'BoostPadel'
            ? 'https://store.padel1.app'
            : brand === 'Padel One'
              ? 'https://padel1.app'
              : 'https://sportsevents.app',
        imageUrl,
      })
      facebook_published = true
      facebook_post_id = fb.postId
    } catch (e) {
      errors.facebook =
        e instanceof Error ? e.message : 'Erro Facebook desconhecido'
    }
  }

  const ok = instagram_published || facebook_published
  const status: SocialPostStatus = ok ? 'published' : 'draft'

  const insertPayload: Record<string, unknown> = {
    slogan,
    caption,
    hub,
    brand,
    status,
    scheduled_at: null,
    image_url: imageUrl,
    asset_id: body.asset_id || null,
    instagram_published,
    facebook_published,
    instagram_media_id,
    facebook_post_id,
    errors: Object.keys(errors).length ? errors : null,
    created_by: auth.user.id,
  }

  const { data: saved, error: saveError } = await client
    .from('social_posts')
    .insert(insertPayload)
    .select(POST_SELECT)
    .single()

  if (saveError) {
    // Tenta guardar sem colunas novas se migration em falta
    const { data: legacySaved, error: legacyError } = await client
      .from('social_posts')
      .insert({
        slogan,
        caption,
        hub,
        image_url: imageUrl,
        asset_id: body.asset_id || null,
        instagram_published,
        facebook_published,
        instagram_media_id,
        facebook_post_id,
        errors: Object.keys(errors).length ? errors : null,
        created_by: auth.user.id,
      })
      .select(
        'id, slogan, caption, hub, image_url, asset_id, instagram_published, facebook_published, instagram_media_id, facebook_post_id, errors, created_at'
      )
      .single()

    if (legacyError) {
      return NextResponse.json(
        {
          error: saveError.message,
          instagram_published,
          facebook_published,
          errors,
          migration_needed: true,
        },
        { status: 500 }
      )
    }

    return NextResponse.json(
      {
        success: ok,
        post: {
          ...legacySaved,
          brand,
          status,
          scheduled_at: null,
        },
        instagram_published,
        facebook_published,
        errors,
        migration_needed: true,
      },
      { status: ok ? 200 : 502 }
    )
  }

  return NextResponse.json(
    {
      success: ok,
      post: saved,
      instagram_published,
      facebook_published,
      errors,
    },
    { status: ok ? 200 : 502 }
  )
}
