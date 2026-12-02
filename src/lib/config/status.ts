/**
 * Read-only integration status for Configuração.
 * Never returns secret values — only presence / public URLs.
 */

import {
  resolveBoostAnonKey,
  resolveBoostApiUrl,
} from '@/lib/supabase/admin'

export type IntegrationStatus = {
  id: string
  label: string
  connected: boolean
  detail: string
  /** Public URL safe to show (never a secret). */
  publicUrl?: string | null
  /** Where to fix if missing. */
  fixHint: string
}

export type ProductConfigStatus = {
  product: 'boost' | 'padel1' | 'sportsevents' | 'hub'
  label: string
  integrations: IntegrationStatus[]
  connectedCount: number
  totalCount: number
}

function present(value: string | undefined | null): boolean {
  return Boolean(value && String(value).trim())
}

function publicOrMissing(value: string | undefined, fallback: string): string {
  return present(value) ? String(value) : fallback
}

/** Project ref from https://xxxx.supabase.co */
export function parseSupabaseProjectRef(
  url: string | undefined
): string | null {
  if (!url) return null
  try {
    const host = new URL(url).hostname
    const match = /^([a-z0-9]+)\.supabase\.co$/i.exec(host)
    return match?.[1] ?? null
  } catch {
    return null
  }
}

export function getBoostProjectRef(): string | null {
  return (
    process.env.BOOST_SUPABASE_PROJECT_REF?.trim() ||
    parseSupabaseProjectRef(process.env.BOOST_SUPABASE_URL) ||
    null
  )
}

/** Management API token for writing Boost Edge secrets (server-only). */
export function getSupabaseManagementToken(): string | null {
  const token =
    process.env.BOOST_SUPABASE_ACCESS_TOKEN?.trim() ||
    process.env.SUPABASE_ACCESS_TOKEN?.trim() ||
    null
  return token || null
}

export function managementApiConfigured(): boolean {
  return Boolean(getSupabaseManagementToken() && getBoostProjectRef())
}

function item(
  partial: Omit<IntegrationStatus, 'connected'> & { connected: boolean }
): IntegrationStatus {
  return partial
}

export function getBoostConfigStatus(): ProductConfigStatus {
  const storeUrl = publicOrMissing(
    process.env.NEXT_PUBLIC_BOOST_STORE_URL,
    'https://store.padel1.app'
  )
  const tourAppUrl = publicOrMissing(
    process.env.NEXT_PUBLIC_TOUR_APP_URL,
    'https://tour.padel1.app'
  )
  const adminUrl = publicOrMissing(
    process.env.NEXT_PUBLIC_BOOST_ADMIN_URL,
    'https://admin.sportsevents.app'
  )
  const edgeAuth =
    present(process.env.BOOST_EDGE_AUTH_EMAIL) &&
    present(process.env.BOOST_EDGE_AUTH_PASSWORD)
  const edgeUser = present(process.env.BOOST_EDGE_USER_ID)
  const edgeUrl = resolveBoostApiUrl()
  const edgeAnon = present(resolveBoostAnonKey())
  const edgeOverride = present(
    process.env.BOOST_EDGE_URL || process.env.NEXT_PUBLIC_BOOST_EDGE_URL
  )
  const edgeOk = edgeAnon && (edgeAuth || edgeUser)

  const integrations: IntegrationStatus[] = [
    item({
      id: 'boost-edge-url',
      label: 'Edge Functions URL',
      connected: Boolean(edgeUrl),
      detail: edgeOverride
        ? `Override BOOST_EDGE_URL → ${edgeUrl}`
        : `Default SE → ${edgeUrl}`,
      publicUrl: edgeUrl,
      fixHint:
        'Default SE. Só define BOOST_EDGE_URL se precisares de override de emergência (legado Boost).',
    }),
    item({
      id: 'boost-supabase-url',
      label: 'Boost URL legado (opcional)',
      connected: present(process.env.BOOST_SUPABASE_URL),
      detail: present(process.env.BOOST_SUPABASE_URL)
        ? 'BOOST_SUPABASE_URL definido (só override legado)'
        : 'Não necessário — dados/Edge defaultam SE',
      fixHint: 'Opcional. Remover se apontar ao Boost legado após cutover Edge SE.',
    }),
    item({
      id: 'boost-service-role',
      label: 'Boost service role legado',
      connected: present(process.env.BOOST_SUPABASE_SERVICE_ROLE_KEY),
      detail: present(process.env.BOOST_SUPABASE_SERVICE_ROLE_KEY)
        ? 'Presente (só Auth Edge se override = Boost)'
        : 'Não necessário com Edge SE (usa SUPABASE_SERVICE_ROLE_KEY)',
      fixHint: 'Opcional — só se BOOST_EDGE_URL = Boost legado.',
    }),
    item({
      id: 'boost-anon',
      label: 'Edge anon',
      connected: edgeAnon,
      detail: edgeAnon
        ? present(process.env.BOOST_EDGE_ANON_KEY) ||
          present(process.env.NEXT_PUBLIC_BOOST_EDGE_ANON_KEY)
          ? 'BOOST_EDGE_ANON_KEY / override'
          : 'NEXT_PUBLIC_SUPABASE_ANON_KEY (SE)'
        : 'Falta NEXT_PUBLIC_SUPABASE_ANON_KEY (ou BOOST_EDGE_ANON_KEY)',
      fixHint: 'Netlify admin → NEXT_PUBLIC_SUPABASE_ANON_KEY (SE)',
    }),
    item({
      id: 'boost-edge-auth',
      label: 'Edge invoke credentials',
      connected: edgeOk,
      detail: edgeOk
        ? edgeAuth
          ? 'BOOST_EDGE_AUTH_EMAIL/PASSWORD OK (Auth do projecto Edge)'
          : 'BOOST_EDGE_USER_ID OK'
        : 'Falta BOOST_EDGE_AUTH_* ou BOOST_EDGE_USER_ID (user Auth SE)',
      fixHint:
        'Netlify admin → BOOST_EDGE_AUTH_EMAIL+PASSWORD ou BOOST_EDGE_USER_ID no Auth SE',
    }),
    item({
      id: 'boost-store-url',
      label: 'Store URL',
      connected: present(process.env.NEXT_PUBLIC_BOOST_STORE_URL),
      detail: storeUrl,
      publicUrl: storeUrl,
      fixHint: 'Netlify admin → NEXT_PUBLIC_BOOST_STORE_URL',
    }),
    item({
      id: 'tour-app-url',
      label: 'App Tour URL',
      connected: present(process.env.NEXT_PUBLIC_TOUR_APP_URL),
      detail: tourAppUrl,
      publicUrl: tourAppUrl,
      fixHint:
        'Netlify admin → NEXT_PUBLIC_TOUR_APP_URL=https://tour.padel1.app (default no código se vazio)',
    }),
    item({
      id: 'boost-admin-deeplink',
      label: 'Admin legacy deep-link',
      connected: present(process.env.NEXT_PUBLIC_BOOST_ADMIN_URL),
      detail: adminUrl,
      publicUrl: adminUrl,
      fixHint: 'Netlify admin → NEXT_PUBLIC_BOOST_ADMIN_URL',
    }),
    item({
      id: 'boost-mgmt-api',
      label: 'Management API (Edge secrets)',
      connected: managementApiConfigured(),
      detail: managementApiConfigured()
        ? 'Token + project ref OK — hub pode actualizar secrets Edge'
        : 'Sem SUPABASE_ACCESS_TOKEN / BOOST_SUPABASE_ACCESS_TOKEN ou project ref',
      fixHint:
        'Netlify admin → SUPABASE_ACCESS_TOKEN (PAT) + BOOST_SUPABASE_PROJECT_REF opcional',
    }),
  ]

  return {
    product: 'boost',
    label: 'Store',
    integrations,
    connectedCount: integrations.filter((i) => i.connected).length,
    totalCount: integrations.length,
  }
}

export function getPadel1ConfigStatus(): ProductConfigStatus {
  const hq = publicOrMissing(
    process.env.NEXT_PUBLIC_PADEL1_HQ_URL,
    'https://manager.padel1.app/#super-admin'
  )
  const supabaseOk =
    present(process.env.PADEL1_SUPABASE_URL) &&
    present(process.env.PADEL1_SUPABASE_ANON_KEY) &&
    present(process.env.PADEL1_SUPABASE_SERVICE_ROLE_KEY)

  const integrations: IntegrationStatus[] = [
    item({
      id: 'padel1-url',
      label: 'Padel1 Supabase URL',
      connected: present(process.env.PADEL1_SUPABASE_URL),
      detail: present(process.env.PADEL1_SUPABASE_URL)
        ? 'PADEL1_SUPABASE_URL definido'
        : 'PADEL1_SUPABASE_URL em falta',
      fixHint: 'Netlify admin → PADEL1_SUPABASE_URL',
    }),
    item({
      id: 'padel1-anon',
      label: 'Padel1 anon key',
      connected: present(process.env.PADEL1_SUPABASE_ANON_KEY),
      detail: present(process.env.PADEL1_SUPABASE_ANON_KEY)
        ? 'Anon key presente'
        : 'PADEL1_SUPABASE_ANON_KEY em falta',
      fixHint: 'Netlify admin → PADEL1_SUPABASE_ANON_KEY',
    }),
    item({
      id: 'padel1-service',
      label: 'Padel1 service role',
      connected: present(process.env.PADEL1_SUPABASE_SERVICE_ROLE_KEY),
      detail: present(process.env.PADEL1_SUPABASE_SERVICE_ROLE_KEY)
        ? 'Service role presente (server-only)'
        : 'PADEL1_SUPABASE_SERVICE_ROLE_KEY em falta',
      fixHint: 'Netlify admin → PADEL1_SUPABASE_SERVICE_ROLE_KEY',
    }),
    item({
      id: 'padel1-bundle',
      label: 'Pacote KPIs / bridge Padel1',
      connected: supabaseOk,
      detail: supabaseOk
        ? 'URL + anon + service role OK para leitura hub'
        : 'Falta pelo menos uma de PADEL1_SUPABASE_*',
      fixHint: 'Completar trio PADEL1_* no Netlify admin',
    }),
    item({
      id: 'padel1-hq',
      label: 'HQ deep-link',
      connected: present(process.env.NEXT_PUBLIC_PADEL1_HQ_URL),
      detail: hq,
      publicUrl: hq,
      fixHint: 'Netlify admin → NEXT_PUBLIC_PADEL1_HQ_URL',
    }),
    item({
      id: 'padel1-stripe-external',
      label: 'Stripe plataforma (HQ)',
      connected: false,
      detail:
        'Secrets Stripe HQ vivem no projecto padel1 / Manager — fora do env admin (Fase 3 write)',
      publicUrl: 'https://dashboard.stripe.com',
      fixHint:
        'Dashboard Stripe da conta Padel1 + intent no hub /configuracao/padel1',
    }),
  ]

  return {
    product: 'padel1',
    label: 'Padel One',
    integrations,
    connectedCount: integrations.filter((i) => i.connected).length,
    totalCount: integrations.length,
  }
}

export function getSportsEventsConfigStatus(): ProductConfigStatus {
  const adminUrl = publicOrMissing(
    process.env.NEXT_PUBLIC_SITE_URL,
    'https://admin.sportsevents.app'
  )
  const authOk =
    present(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
    present(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) &&
    present(process.env.SUPABASE_SERVICE_ROLE_KEY)

  const integrations: IntegrationStatus[] = [
    item({
      id: 'se-url',
      label: 'SE Supabase URL (Auth hub)',
      connected: present(process.env.NEXT_PUBLIC_SUPABASE_URL),
      detail: present(process.env.NEXT_PUBLIC_SUPABASE_URL)
        ? 'NEXT_PUBLIC_SUPABASE_URL definido'
        : 'NEXT_PUBLIC_SUPABASE_URL em falta',
      fixHint: 'Netlify admin → NEXT_PUBLIC_SUPABASE_URL',
    }),
    item({
      id: 'se-anon',
      label: 'SE anon key',
      connected: present(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
      detail: present(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
        ? 'Anon key presente'
        : 'NEXT_PUBLIC_SUPABASE_ANON_KEY em falta',
      fixHint: 'Netlify admin → NEXT_PUBLIC_SUPABASE_ANON_KEY',
    }),
    item({
      id: 'se-service',
      label: 'SE service role',
      connected: present(process.env.SUPABASE_SERVICE_ROLE_KEY),
      detail: present(process.env.SUPABASE_SERVICE_ROLE_KEY)
        ? 'Service role presente (hub_staff / intents)'
        : 'SUPABASE_SERVICE_ROLE_KEY em falta',
      fixHint: 'Netlify admin → SUPABASE_SERVICE_ROLE_KEY',
    }),
    item({
      id: 'se-auth-bundle',
      label: 'Auth hub + hub_staff',
      connected: authOk,
      detail: authOk
        ? 'URL + anon + service role OK'
        : 'Completar trio SUPABASE_* do SE no Netlify admin',
      fixHint: 'Netlify admin → NEXT_PUBLIC_SUPABASE_* + SERVICE_ROLE',
    }),
    item({
      id: 'se-admin',
      label: 'Equipa hub (/equipa)',
      connected: true,
      detail: `${(adminUrl || 'https://admin.sportsevents.app').replace(/\/$/, '')}/equipa`,
      publicUrl: `${(adminUrl || 'https://admin.sportsevents.app').replace(/\/$/, '')}/equipa`,
      fixHint: 'Staff no hub — sem sportsevents.app/admin',
    }),
    item({
      id: 'se-stripe-external',
      label: 'Stripe Connect (site SE)',
      connected: false,
      detail:
        'Secrets Stripe do site público no Netlify sportsevents.app (não admin)',
      publicUrl: 'https://dashboard.stripe.com',
      fixHint: 'Netlify sportsevents.app + intent em /configuracao/sportsevents',
    }),
    item({
      id: 'se-meta-ai',
      label: 'Meta Social (hub admin)',
      connected:
        present(process.env['META_PAGE_ACCESS_TOKEN']) &&
        present(process.env['META_PAGE_ID']) &&
        present(process.env['INSTAGRAM_BUSINESS_ACCOUNT_ID']),
      detail:
        'META_PAGE_ACCESS_TOKEN + META_PAGE_ID + INSTAGRAM_BUSINESS_ACCOUNT_ID no Netlify admin-padel (admin.sportsevents.app) — não no site sportsevents',
      publicUrl:
        'https://app.netlify.com/projects/admin-padel/configuration/env',
      fixHint:
        'Netlify admin-padel → Production + All/Runtime → Clear cache and deploy · GET /api/se/content/meta-status',
    }),
  ]

  return {
    product: 'sportsevents',
    label: 'SportsEvents',
    integrations,
    connectedCount: integrations.filter((i) => i.connected).length,
    totalCount: integrations.length,
  }
}

export function getHubConfigStatus(): ProductConfigStatus {
  const site = publicOrMissing(
    process.env.NEXT_PUBLIC_SITE_URL,
    'https://admin.sportsevents.app'
  )
  const integrations: IntegrationStatus[] = [
    item({
      id: 'hub-site',
      label: 'Site URL',
      connected: present(process.env.NEXT_PUBLIC_SITE_URL),
      detail: site,
      publicUrl: site,
      fixHint: 'Netlify admin → NEXT_PUBLIC_SITE_URL',
    }),
    item({
      id: 'hub-auth',
      label: 'Auth SE (login hub)',
      connected:
        present(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
        present(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
      detail: 'Mesmo projeto Supabase SportsEvents',
      fixHint: 'NEXT_PUBLIC_SUPABASE_URL + ANON_KEY',
    }),
    item({
      id: 'hub-service',
      label: 'Service role (hub_staff)',
      connected: present(process.env.SUPABASE_SERVICE_ROLE_KEY),
      detail: present(process.env.SUPABASE_SERVICE_ROLE_KEY)
        ? 'OK para staff + config intents'
        : 'SUPABASE_SERVICE_ROLE_KEY em falta',
      fixHint: 'Netlify admin → SUPABASE_SERVICE_ROLE_KEY',
    }),
    item({
      id: 'hub-bridge-ttl',
      label: 'Bridge link TTL',
      connected: present(process.env.BRIDGE_LINK_TTL_SECONDS),
      detail: present(process.env.BRIDGE_LINK_TTL_SECONDS)
        ? `${process.env.BRIDGE_LINK_TTL_SECONDS}s`
        : 'Default 300s (opcional)',
      fixHint: 'Netlify admin → BRIDGE_LINK_TTL_SECONDS (opcional)',
    }),
    item({
      id: 'hub-mgmt',
      label: 'Supabase Management token',
      connected: present(
        process.env.BOOST_SUPABASE_ACCESS_TOKEN ||
          process.env.SUPABASE_ACCESS_TOKEN
      ),
      detail: present(
        process.env.BOOST_SUPABASE_ACCESS_TOKEN ||
          process.env.SUPABASE_ACCESS_TOKEN
      )
        ? 'Token presente (server-only)'
        : 'Ausente — rotação secrets Edge SE só via checklist',
      fixHint: 'PAT em SUPABASE_ACCESS_TOKEN ou BOOST_SUPABASE_ACCESS_TOKEN',
    }),
    item({
      id: 'hub-netlify-api',
      label: 'Netlify API (env visibility)',
      connected:
        present(process.env.NETLIFY_AUTH_TOKEN) &&
        present(process.env.NETLIFY_ACCOUNT_ID),
      detail:
        present(process.env.NETLIFY_AUTH_TOKEN) &&
        present(process.env.NETLIFY_ACCOUNT_ID)
          ? 'Token + account id OK — hub lista nomes de env'
          : 'Sem NETLIFY_AUTH_TOKEN / NETLIFY_ACCOUNT_ID — só presença runtime',
      publicUrl: 'https://app.netlify.com/user/applications#personal-access-tokens',
      fixHint:
        'Netlify → Personal access token + account id (+ SITE_ID opcional)',
    }),
  ]

  return {
    product: 'hub',
    label: 'Hub (staff / env)',
    integrations,
    connectedCount: integrations.filter((i) => i.connected).length,
    totalCount: integrations.length,
  }
}

export function getAllConfigStatuses(): ProductConfigStatus[] {
  return [
    getBoostConfigStatus(),
    getPadel1ConfigStatus(),
    getSportsEventsConfigStatus(),
    getHubConfigStatus(),
  ]
}
