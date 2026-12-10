import { storeBaseUrl } from '@/lib/boost/legacy-padel-iq'

export type StorePromoSummary = {
  id: string
  code: string
  label: string
  percentOff: number
  active: boolean
  maxRedemptions: number | null
  timesRedeemed: number
  couponId: string
  storeUrl: string
  created: number
}

/** Stripe só aceita A–Z, 0–9 e hífen no código de face. */
export function normalizePromoCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9-]/g, '')
}

/** Cupão Stripe estável por código+% (reutilizável se já existir). */
export function couponIdForPromo(code: string, percentOff: number): string {
  const slug = code
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  const id = `store_${slug}_${percentOff}_off`
  return id.slice(0, 40)
}

export function storePromoUrl(code: string): string {
  const base = storeBaseUrl()
  return `${base}/?promo=${encodeURIComponent(normalizePromoCode(code))}`
}

export const DEFAULT_PROMO_MAX_REDEMPTIONS = 500
