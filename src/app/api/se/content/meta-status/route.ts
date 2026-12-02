import { NextResponse } from 'next/server'
import { requireSeStaff } from '@/lib/sportsevents/auth'
import {
  getMetaEnv,
  metaEnvStatusPayload,
  readServerEnv,
} from '@/lib/sportsevents/content-automation/meta-env'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const GRAPH = 'https://graph.facebook.com/v19.0'

/** Diagnóstico (sem revelar secrets): env Meta + scopes reais do token. */
export async function GET() {
  const auth = await requireSeStaff()
  if (auth.error || !auth.user) {
    return NextResponse.json(
      { error: auth.error || 'Não autenticado' },
      { status: auth.status || 401 }
    )
  }

  const envStatus = metaEnvStatusPayload()
  const env = getMetaEnv()
  const token = env.META_PAGE_ACCESS_TOKEN
  const configuredPageId = env.META_PAGE_ID

  let token_valid: boolean | null = null
  let token_type: string | null = null
  let token_page_id: string | null = null
  let token_page_name: string | null = null
  let scopes: string[] = []
  let has_pages_manage_posts = false
  let has_pages_read_engagement = false
  let token_debug_error: string | null = null
  let page_id_matches_token = false

  if (token) {
    try {
      const res = await fetch(
        `${GRAPH}/debug_token?input_token=${encodeURIComponent(token)}&access_token=${encodeURIComponent(token)}`
      )
      const data = (await res.json()) as {
        data?: {
          is_valid?: boolean
          type?: string
          scopes?: string[]
          profile_id?: string
        }
        error?: { message?: string }
      }
      if (data.error?.message) {
        token_debug_error = data.error.message
      } else {
        token_valid = Boolean(data.data?.is_valid)
        token_type = data.data?.type || null
        scopes = data.data?.scopes || []
        has_pages_manage_posts = scopes.includes('pages_manage_posts')
        has_pages_read_engagement = scopes.includes('pages_read_engagement')
        token_page_id = data.data?.profile_id || null
      }

      const meRes = await fetch(
        `${GRAPH}/me?fields=id,name&access_token=${encodeURIComponent(token)}`
      )
      const me = (await meRes.json()) as {
        id?: string
        name?: string
      }
      if (me.id) {
        token_page_id = me.id
        token_page_name = me.name || null
      }
      page_id_matches_token = Boolean(
        configuredPageId &&
          token_page_id &&
          String(configuredPageId) === String(token_page_id)
      )
    } catch (e) {
      token_debug_error =
        e instanceof Error ? e.message : 'Falha ao contactar Graph API'
    }
  }

  const env_ok =
    envStatus.present.META_PAGE_ACCESS_TOKEN &&
    envStatus.present.META_PAGE_ID

  return NextResponse.json({
    openai: Boolean(
      readServerEnv('OPENAI_API_KEY') || readServerEnv('OPENAI_BASE_URL')
    ),
    /** booleans por nome exacto — nunca valores */
    meta_page_token: envStatus.present.META_PAGE_ACCESS_TOKEN,
    meta_page_id: envStatus.present.META_PAGE_ID,
    configured_page_id: configuredPageId || null,
    instagram_business_id: envStatus.present.INSTAGRAM_BUSINESS_ACCOUNT_ID,
    /** Quais das 3 faltam (só nomes) */
    missing: envStatus.missing,
    present: envStatus.present,
    aliases_misnamed: envStatus.aliases_misnamed,
    all_present: envStatus.all_present,
    netlify_site_hint: envStatus.netlify_site_hint,
    domain_hint: envStatus.domain_hint,
    netlify_app_url: envStatus.netlify_app_url,
    env_ui_url: envStatus.env_ui_url,
    site_url: readServerEnv('NEXT_PUBLIC_SITE_URL') || readServerEnv('URL') || null,
    context: process.env.CONTEXT || process.env.NODE_ENV || null,
    token_valid,
    token_type,
    token_page_id,
    token_page_name,
    page_id_matches_token,
    scopes,
    has_pages_manage_posts,
    has_pages_read_engagement,
    token_debug_error,
    ready_for_facebook:
      env_ok && has_pages_manage_posts && page_id_matches_token,
    ready_for_instagram:
      envStatus.present.META_PAGE_ACCESS_TOKEN &&
      envStatus.present.INSTAGRAM_BUSINESS_ACCOUNT_ID,
  })
}
