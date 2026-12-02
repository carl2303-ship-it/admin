/**
 * Leitura segura das env Meta no hub (admin.sportsevents.app / site Netlify admin-padel).
 * - Acesso dinâmico a process.env[key] para evitar inline de build do Next.js
 * - Fallback opcional a Netlify.env.get quando existir (funções Netlify)
 * - Nunca devolve valores — só presença / nomes em falta
 */

export const META_ENV_KEYS = [
  'META_PAGE_ACCESS_TOKEN',
  'META_PAGE_ID',
  'INSTAGRAM_BUSINESS_ACCOUNT_ID',
] as const

export type MetaEnvKey = (typeof META_ENV_KEYS)[number]

export type MetaEnvSnapshot = {
  META_PAGE_ACCESS_TOKEN: string
  META_PAGE_ID: string
  INSTAGRAM_BUSINESS_ACCOUNT_ID: string
}

/** Nomes errados que o Carlos pode ter copiado do SE / intents antigos. */
export const META_ENV_ALIAS_WARNINGS: Record<string, MetaEnvKey> = {
  META_ACCESS_TOKEN: 'META_PAGE_ACCESS_TOKEN',
  META_IG_USER_ID: 'INSTAGRAM_BUSINESS_ACCOUNT_ID',
  INSTAGRAM_ACCOUNT_ID: 'INSTAGRAM_BUSINESS_ACCOUNT_ID',
  FB_PAGE_ID: 'META_PAGE_ID',
  FACEBOOK_PAGE_ID: 'META_PAGE_ID',
}

function readNetlifyEnv(key: string): string {
  try {
    const netlify = (
      globalThis as {
        Netlify?: { env?: { get?: (k: string) => string | undefined } }
      }
    ).Netlify
    const value = netlify?.env?.get?.(key)
    return value?.trim() || ''
  } catch {
    return ''
  }
}

/** Lê uma env server-side em runtime (sem revelar o valor ao caller tipado). */
export function readServerEnv(key: string): string {
  const fromProcess = process.env[key]
  if (typeof fromProcess === 'string' && fromProcess.trim()) {
    return fromProcess.trim()
  }
  return readNetlifyEnv(key)
}

export function getMetaEnv(): MetaEnvSnapshot {
  return {
    META_PAGE_ACCESS_TOKEN: readServerEnv('META_PAGE_ACCESS_TOKEN'),
    META_PAGE_ID: readServerEnv('META_PAGE_ID'),
    INSTAGRAM_BUSINESS_ACCOUNT_ID: readServerEnv(
      'INSTAGRAM_BUSINESS_ACCOUNT_ID'
    ),
  }
}

export function metaEnvPresent(key: MetaEnvKey): boolean {
  return Boolean(getMetaEnv()[key])
}

export type MetaMissingOptions = {
  /** Precisa de Page ID (Facebook). Default true. */
  facebook?: boolean
  /** Precisa de IG Business ID. Default true. */
  instagram?: boolean
}

/** Lista só os nomes em falta (nunca valores). */
export function missingMetaEnvKeys(
  options: MetaMissingOptions = {}
): MetaEnvKey[] {
  const wantFb = options.facebook !== false
  const wantIg = options.instagram !== false
  const env = getMetaEnv()
  const missing: MetaEnvKey[] = []
  if (!env.META_PAGE_ACCESS_TOKEN) missing.push('META_PAGE_ACCESS_TOKEN')
  if (wantFb && !env.META_PAGE_ID) missing.push('META_PAGE_ID')
  if (wantIg && !env.INSTAGRAM_BUSINESS_ACCOUNT_ID) {
    missing.push('INSTAGRAM_BUSINESS_ACCOUNT_ID')
  }
  return missing
}

/** Aliases presentes no runtime (indicam typo de nome no Netlify). */
export function detectMetaEnvAliases(): Array<{
  found: string
  useInstead: MetaEnvKey
}> {
  const hits: Array<{ found: string; useInstead: MetaEnvKey }> = []
  for (const [alias, canonical] of Object.entries(META_ENV_ALIAS_WARNINGS)) {
    if (readServerEnv(alias) && !metaEnvPresent(canonical)) {
      hits.push({ found: alias, useInstead: canonical })
    }
  }
  return hits
}

export function metaEnvWhereHint(): string {
  if (process.env.NODE_ENV === 'development') {
    return 'no ficheiro .env.local (reinicia o next dev depois de gravar)'
  }
  return (
    'no Netlify do site admin-padel (admin.sportsevents.app) → ' +
    'Environment variables → scopes Production + Runtime/All → ' +
    'depois Deploys → Clear cache and deploy site'
  )
}

/** Mensagem de erro segura para APIs de publicação. */
export function metaEnvMissingError(
  missing: MetaEnvKey[],
  options?: { aliases?: ReturnType<typeof detectMetaEnvAliases> }
): string {
  const parts = [
    `Faltam env Meta: ${missing.join(', ')}`,
    `(${metaEnvWhereHint()})`,
  ]
  const aliases = options?.aliases ?? detectMetaEnvAliases()
  if (aliases.length) {
    parts.push(
      'Nomes errados detectados: ' +
        aliases
          .map((a) => `${a.found} → usa ${a.useInstead}`)
          .join('; ')
    )
  }
  return parts.join(' ')
}

/** Snapshot só booleans + missing — seguro para JSON ao browser. */
export function metaEnvStatusPayload() {
  const env = getMetaEnv()
  const present = {
    META_PAGE_ACCESS_TOKEN: Boolean(env.META_PAGE_ACCESS_TOKEN),
    META_PAGE_ID: Boolean(env.META_PAGE_ID),
    INSTAGRAM_BUSINESS_ACCOUNT_ID: Boolean(env.INSTAGRAM_BUSINESS_ACCOUNT_ID),
  }
  const missing = META_ENV_KEYS.filter((k) => !present[k])
  return {
    present,
    missing,
    aliases_misnamed: detectMetaEnvAliases(),
    netlify_site_hint: 'admin-padel',
    domain_hint: 'admin.sportsevents.app',
    /** URL pública do site Netlify (confirma que o domínio aponta para admin-padel). */
    netlify_app_url: 'https://admin-padel.netlify.app',
    env_ui_url: 'https://app.netlify.com/projects/admin-padel/configuration/env',
    all_present: missing.length === 0,
  }
}
