'use server'

import type Stripe from 'stripe'
import { getStripe } from '@/lib/sportsevents/stripe-client'
import { requireBoostModule } from './auth'
import { guardWrite, revalidateBoost } from './actions-shared'
import {
  DEFAULT_PROMO_MAX_REDEMPTIONS,
  couponIdForPromo,
  normalizePromoCode,
  storePromoUrl,
  type StorePromoSummary,
} from './store-promo'

function couponFromPromo(
  promo: Stripe.PromotionCode
): string | Stripe.Coupon | null {
  return promo.promotion?.coupon ?? null
}

function couponPercent(coupon: string | Stripe.Coupon | null): number {
  if (!coupon || typeof coupon === 'string') return 0
  return typeof coupon.percent_off === 'number' ? coupon.percent_off : 0
}

function couponLabel(coupon: string | Stripe.Coupon | null): string {
  if (!coupon || typeof coupon === 'string') return ''
  return coupon.name || ''
}

function couponIdOf(coupon: string | Stripe.Coupon | null): string {
  if (!coupon) return ''
  if (typeof coupon === 'string') return coupon
  return coupon.id
}

function toSummary(promo: Stripe.PromotionCode): StorePromoSummary {
  const coupon = couponFromPromo(promo)
  const code = promo.code
  return {
    id: promo.id,
    code,
    label: couponLabel(coupon) || code,
    percentOff: couponPercent(coupon),
    active: promo.active,
    maxRedemptions: promo.max_redemptions,
    timesRedeemed: promo.times_redeemed,
    couponId: couponIdOf(coupon),
    storeUrl: storePromoUrl(code),
    created: promo.created,
  }
}

async function ensurePercentCoupon(
  stripe: Stripe,
  code: string,
  percentOff: number,
  label: string
): Promise<Stripe.Coupon> {
  const id = couponIdForPromo(code, percentOff)
  try {
    const existing = await stripe.coupons.retrieve(id)
    if (
      typeof existing.percent_off === 'number' &&
      existing.percent_off === percentOff
    ) {
      return existing
    }
  } catch {
    // não existe — criar
  }

  return stripe.coupons.create({
    id,
    percent_off: percentOff,
    duration: 'once',
    name: label.slice(0, 40),
    metadata: {
      source: 'hub-store-promo-qr',
      promo_code: code,
    },
  })
}

export async function createStorePromo(formData: FormData): Promise<
  | { ok: true; promo: StorePromoSummary; reused: boolean }
  | { ok: false; error: string }
> {
  const g = await guardWrite()
  if (!g.ok) return g

  const code = normalizePromoCode(String(formData.get('code') || ''))
  const label = String(formData.get('label') || '').trim()
  const percentRaw = String(formData.get('percent_off') || '').trim()
  const percentOff = Number(percentRaw)
  const maxPeopleRaw = String(formData.get('max_people') || '').trim()
  const maxRedemptions = maxPeopleRaw
    ? Math.max(1, Math.floor(Number(maxPeopleRaw)) || DEFAULT_PROMO_MAX_REDEMPTIONS)
    : DEFAULT_PROMO_MAX_REDEMPTIONS

  if (!code) {
    return {
      ok: false,
      error: 'Código obrigatório (ex. TORNEIO20). Só letras, números e hífen.',
    }
  }
  if (!label) return { ok: false, error: 'Etiqueta / nome obrigatório.' }
  if (!Number.isFinite(percentOff) || percentOff < 1 || percentOff > 100) {
    return { ok: false, error: 'Percentagem inválida (1–100).' }
  }

  const stripe = await getStripe()
  if (!stripe) {
    return {
      ok: false,
      error:
        'Stripe SE não configurado (STRIPE_SECRET_KEY). Vai a Configuração → SportsEvents.',
    }
  }

  try {
    const existing = await stripe.promotionCodes.list({
      code,
      limit: 1,
      expand: ['data.promotion.coupon'],
    })
    if (existing.data[0]) {
      const promo = toSummary(existing.data[0])
      revalidateBoost(['/produtos/boost/promos-qr'])
      return { ok: true, promo, reused: true }
    }

    const coupon = await ensurePercentCoupon(stripe, code, percentOff, label)

    const created = await stripe.promotionCodes.create({
      promotion: { type: 'coupon', coupon: coupon.id },
      code,
      active: true,
      max_redemptions: maxRedemptions,
      metadata: {
        source: 'hub-store-promo-qr',
        label,
        per_person: 'boost.store_promo_redemptions',
      },
    })

    const promo: StorePromoSummary = {
      id: created.id,
      code: created.code,
      label,
      percentOff,
      active: created.active,
      maxRedemptions: created.max_redemptions,
      timesRedeemed: created.times_redeemed,
      couponId: coupon.id,
      storeUrl: storePromoUrl(created.code),
      created: created.created,
    }

    revalidateBoost(['/produtos/boost/promos-qr'])
    return { ok: true, promo, reused: false }
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Erro Stripe'
    return { ok: false, error: message }
  }
}

export async function listStorePromos(): Promise<
  | { ok: true; promos: StorePromoSummary[] }
  | { ok: false; error: string }
> {
  const auth = await requireBoostModule()
  if (!auth.user) return { ok: false, error: 'Não autenticado' }
  if (auth.error && !auth.isBootstrap) return { ok: false, error: auth.error }

  const stripe = await getStripe()
  if (!stripe) {
    return {
      ok: false,
      error:
        'Stripe SE não configurado (STRIPE_SECRET_KEY). Vai a Configuração → SportsEvents.',
    }
  }

  try {
    const listed = await stripe.promotionCodes.list({
      limit: 50,
      expand: ['data.promotion.coupon'],
    })
    const promos = listed.data
      .map(toSummary)
      .filter((p) => p.percentOff > 0)
      .sort((a, b) => b.created - a.created)
    return { ok: true, promos }
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'Erro ao listar códigos Stripe',
    }
  }
}
