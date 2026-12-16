import { createHubServiceClient } from '@/lib/supabase/admin'
import { getAppSetting } from '@/lib/sportsevents/app-settings'
import { requirePadel1Client } from '@/lib/padel1/client'
import { getStoreEdgeStatus } from './management-api'

/** Única conta Stripe da empresa: SportsEvents. */
export const STRIPE_ACCOUNT_NAME = 'SportsEvents'
export const EXPECTED_STRIPE_ACCOUNT_ID =
  process.env.STRIPE_EXPECTED_ACCOUNT_ID?.trim() || 'acct_1UGyfc4pTyJz1twL'

export type StripeKeyAccount =
  | { state: 'match'; accountId: string }
  | { state: 'mismatch'; accountId: string }
  | { state: 'invalid' }
  | { state: 'unknown' }

export async function lookupStripeAccount(
  secretKey: string
): Promise<StripeKeyAccount> {
  try {
    const res = await fetch('https://api.stripe.com/v1/account', {
      headers: { Authorization: `Bearer ${secretKey}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    })
    if (res.status === 401) return { state: 'invalid' }
    if (!res.ok) return { state: 'unknown' }
    const data = (await res.json()) as { id?: string }
    if (!data.id) return { state: 'unknown' }
    return data.id === EXPECTED_STRIPE_ACCOUNT_ID
      ? { state: 'match', accountId: data.id }
      : { state: 'mismatch', accountId: data.id }
  } catch {
    return { state: 'unknown' }
  }
}

export type DestinationState = 'ok' | 'problem' | 'unknown'

export type StripeDestination = {
  id: 'sportsevents' | 'padel1' | 'loja'
  label: string
  state: DestinationState
  detail: string
}

export type StripeAccountHealth = {
  ok: boolean
  accountName: string
  accountId: string
  publishablePreview: string | null
  mode: 'live' | 'test' | null
  destinations: StripeDestination[]
  problems: string[]
}

function preview(pk: string | null): string | null {
  return pk ? `${pk.slice(0, 8)}…${pk.slice(-4)}` : null
}

function modeOf(key: string | null): 'live' | 'test' | null {
  if (!key) return null
  if (/^(pk|sk|rk)_live_/.test(key)) return 'live'
  if (/^(pk|sk|rk)_test_/.test(key)) return 'test'
  return null
}

async function readPadel1() {
  try {
    const client = requirePadel1Client()
    const { data, error } = await client
      .from('platform_stripe_config')
      .select('stripe_publishable_key, stripe_secret_key, webhook_secret')
      .limit(1)
      .maybeSingle()
    if (error) return { error: error.message as string }
    return {
      pk: ((data?.stripe_publishable_key as string) || '').trim() || null,
      sk: ((data?.stripe_secret_key as string) || '').trim() || null,
      wh: ((data?.webhook_secret as string) || '').trim() || null,
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Erro' }
  }
}

export async function getStripeAccountHealth(): Promise<StripeAccountHealth> {
  const [sePk, seSk, padel1, edge] = await Promise.all([
    getAppSetting('stripe_publishable_key'),
    getAppSetting('stripe_secret_key'),
    readPadel1(),
    getStoreEdgeStatus(),
  ])

  const seAccount = seSk ? await lookupStripeAccount(seSk) : null
  const destinations: StripeDestination[] = []
  const problems: string[] = []

  // SportsEvents
  {
    let state: DestinationState = 'ok'
    let detail = 'Chaves ligadas à conta SportsEvents'
    if (!sePk || !seSk) {
      state = 'problem'
      detail = `Falta ${!sePk && !seSk ? 'chave pública e secreta' : !sePk ? 'chave pública' : 'chave secreta'}`
    } else if (modeOf(sePk) && modeOf(seSk) && modeOf(sePk) !== modeOf(seSk)) {
      state = 'problem'
      detail = 'Chave pública e secreta são de modos diferentes (live/test)'
    } else if (seAccount?.state === 'invalid') {
      state = 'problem'
      detail = 'A Stripe recusou a chave secreta'
    } else if (seAccount?.state === 'mismatch') {
      state = 'problem'
      detail = `Chave de outra conta Stripe (${seAccount.accountId}) — tem de ser SportsEvents`
    } else if (seAccount?.state === 'unknown') {
      state = 'unknown'
      detail = 'Não foi possível confirmar a conta na Stripe agora'
    }
    destinations.push({ id: 'sportsevents', label: 'SportsEvents (site e hub)', state, detail })
  }

  // Padel1
  {
    let state: DestinationState = 'ok'
    let detail = 'Igual à conta SportsEvents'
    if ('error' in padel1) {
      state = 'unknown'
      detail = 'Não foi possível ler a configuração Padel1'
    } else if (!padel1.pk || !padel1.sk) {
      state = 'problem'
      detail = 'Chaves Stripe em falta no Padel1'
    } else if (!sePk || !seSk) {
      state = 'unknown'
      detail = 'Sem chaves SportsEvents para comparar'
    } else if (padel1.pk !== sePk || padel1.sk !== seSk) {
      const acc = await lookupStripeAccount(padel1.sk)
      state = 'problem'
      detail =
        acc.state === 'mismatch'
          ? `Padel1 usa outra conta Stripe (${acc.accountId}) — tem de ser SportsEvents`
          : 'Chaves diferentes das de SportsEvents — volta a guardar abaixo'
    }
    if (
      state === 'ok' &&
      !('error' in padel1) &&
      !padel1.wh
    ) {
      detail += ' · webhook Padel1 opcional (não definido)'
    }
    destinations.push({ id: 'padel1', label: 'Padel1', state, detail })
  }

  // Loja (store.padel1.app) — checkout Edge no projecto SportsEvents
  {
    let state: DestinationState = 'unknown'
    let detail = 'Não verificável aqui (falta token Supabase no admin)'
    if (edge.configured) {
      if (!edge.ok && edge.unauthorized) {
        state = 'problem'
        detail = 'Token Supabase inválido (SUPABASE_ACCESS_TOKEN)'
      } else if (!edge.ok) {
        state = 'unknown'
        detail = `Não foi possível ler o checkout da loja${edge.error ? ` (${edge.error})` : ''}`
      } else if (!edge.stripeSecretPresent) {
        state = 'problem'
        detail = 'Chave secreta em falta no checkout da loja'
      } else if (!edge.stripeWebhookPresent) {
        state = 'problem'
        detail = 'Webhook em falta no checkout da loja'
      } else {
        state = 'ok'
        detail = 'Checkout da loja com chave e webhook'
      }
    }
    destinations.push({ id: 'loja', label: 'Loja (store.padel1.app)', state, detail })
  }

  for (const d of destinations) {
    if (d.state === 'problem') problems.push(`${d.label}: ${d.detail}`)
  }

  return {
    ok: problems.length === 0,
    accountName: STRIPE_ACCOUNT_NAME,
    accountId: EXPECTED_STRIPE_ACCOUNT_ID,
    publishablePreview: preview(sePk),
    mode: modeOf(sePk) ?? modeOf(seSk),
    destinations,
    problems,
  }
}

export async function writeSeStripeSettings(
  values: Record<string, string>,
  userId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const client = createHubServiceClient()
  if (!client) return { ok: false, error: 'SUPABASE_SERVICE_ROLE_KEY em falta' }
  const meta: Record<string, { label: string; is_secret: boolean }> = {
    stripe_secret_key: { label: 'Stripe Secret Key', is_secret: true },
    stripe_publishable_key: { label: 'Stripe Publishable Key', is_secret: false },
    stripe_webhook_secret: { label: 'Stripe Webhook Secret', is_secret: true },
  }
  const now = new Date().toISOString()
  for (const [key, value] of Object.entries(values)) {
    const m = meta[key]
    if (!m || !value) continue
    const { error } = await client.from('app_settings').upsert(
      { key, value, updated_at: now, updated_by: userId, ...m },
      { onConflict: 'key' }
    )
    if (error) return { ok: false, error: error.message }
  }
  return { ok: true }
}

export async function writePadel1Stripe(input: {
  pk?: string
  sk?: string
  webhook?: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const client = requirePadel1Client()
    const { data: existing } = await client
      .from('platform_stripe_config')
      .select('id')
      .limit(1)
      .maybeSingle()
    const payload: Record<string, string> = {
      updated_at: new Date().toISOString(),
    }
    if (input.pk) payload.stripe_publishable_key = input.pk
    if (input.sk) payload.stripe_secret_key = input.sk
    if (input.webhook) payload.webhook_secret = input.webhook
    const { error } = existing?.id
      ? await client.from('platform_stripe_config').update(payload).eq('id', existing.id)
      : await client.from('platform_stripe_config').insert(payload)
    if (error) return { ok: false, error: error.message }
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erro' }
  }
}
