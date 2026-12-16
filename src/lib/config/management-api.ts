/**
 * Secrets Edge do projecto SportsEvents (checkout da loja store.padel1.app).
 * Só nomes — nunca valores. Token PAT: SUPABASE_ACCESS_TOKEN (server-only).
 */

const SE_PROJECT_REF_DEFAULT = 'tprbpeacicadsbmvxcqk'

function projectRef(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  if (url) {
    try {
      const host = new URL(url).hostname
      const ref = host.split('.')[0]
      if (ref) return ref
    } catch {
      /* usa default */
    }
  }
  return SE_PROJECT_REF_DEFAULT
}

function token(): string | null {
  return process.env.SUPABASE_ACCESS_TOKEN?.trim() || null
}

export function edgeWriteConfigured(): boolean {
  return Boolean(token())
}

export type StoreEdgeStatus =
  | { configured: false }
  | {
      configured: true
      ok: boolean
      stripeSecretPresent: boolean
      stripeWebhookPresent: boolean
      unauthorized?: boolean
      error?: string
    }

export async function getStoreEdgeStatus(): Promise<StoreEdgeStatus> {
  const t = token()
  if (!t) return { configured: false }

  try {
    const res = await fetch(
      `https://api.supabase.com/v1/projects/${projectRef()}/secrets`,
      {
        headers: { Authorization: `Bearer ${t}`, Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      }
    )
    if (!res.ok) {
      return {
        configured: true,
        ok: false,
        stripeSecretPresent: false,
        stripeWebhookPresent: false,
        unauthorized: res.status === 401 || res.status === 403,
        error: `HTTP ${res.status}`,
      }
    }
    const payload: unknown = await res.json().catch(() => [])
    const names = new Set<string>()
    if (Array.isArray(payload)) {
      for (const e of payload) {
        if (e && typeof e === 'object' && typeof (e as { name?: unknown }).name === 'string') {
          names.add((e as { name: string }).name)
        }
      }
    }
    return {
      configured: true,
      ok: true,
      stripeSecretPresent: names.has('STRIPE_SECRET_KEY'),
      stripeWebhookPresent: names.has('STRIPE_WEBHOOK_SECRET'),
    }
  } catch (e) {
    return {
      configured: true,
      ok: false,
      stripeSecretPresent: false,
      stripeWebhookPresent: false,
      error: e instanceof Error ? e.message : 'Erro de rede',
    }
  }
}

export async function upsertStoreEdgeSecrets(
  secrets: { name: string; value: string }[]
): Promise<{ ok: true } | { ok: false; error: string }> {
  const t = token()
  if (!t) {
    return {
      ok: false,
      error: 'Falta SUPABASE_ACCESS_TOKEN no Netlify do admin.',
    }
  }
  const body = secrets.filter((s) => s.name && s.value.trim())
  if (body.length === 0) return { ok: true }

  try {
    const res = await fetch(
      `https://api.supabase.com/v1/projects/${projectRef()}/secrets`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${t}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      }
    )
    if (!res.ok) return { ok: false, error: `Supabase HTTP ${res.status}` }
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erro de rede' }
  }
}
