import {
  SOCIAL_HUBS,
  type SocialHub,
} from '@/lib/sportsevents/content-automation/social-hubs'
import type { HubBrand } from '@/lib/sportsevents/hub-brands'

// Re-export canónico partilhado (Blog SE / outros módulos: @/lib/sportsevents/hub-brands)
export {
  HUB_BRANDS,
  SOCIAL_BRANDS,
  isHubBrand,
  isSocialBrand,
  brandPublicLink,
  type HubBrand,
  type SocialBrand,
} from '@/lib/sportsevents/hub-brands'

/** Destinos só aplicam a SportsEvents. */
export function hubForBrand(
  brand: HubBrand,
  hub?: string | null
): SocialHub {
  if (brand !== 'SportsEvents') return 'General'
  if (hub && (SOCIAL_HUBS as readonly string[]).includes(hub)) {
    return hub as SocialHub
  }
  return 'General'
}

export const SOCIAL_POST_STATUSES = [
  'draft',
  'scheduled',
  'published',
] as const

export type SocialPostStatus = (typeof SOCIAL_POST_STATUSES)[number]

export function isSocialPostStatus(v: string): v is SocialPostStatus {
  return (SOCIAL_POST_STATUSES as readonly string[]).includes(v)
}

const BRAND_HASHTAGS: Record<HubBrand, Record<SocialHub | 'default', string>> =
  {
    BoostPadel: {
      default:
        '#padel #BoostPadel #padelstore #padelgear #padellife #padeltraining #racket',
      Algarve:
        '#padel #BoostPadel #Algarve #padelstore #padelgear #padellife',
      Marbella:
        '#padel #BoostPadel #Marbella #padelstore #padelgear #padellife',
      Barcelona:
        '#padel #BoostPadel #Barcelona #padelstore #padelgear #padellife',
      General:
        '#padel #BoostPadel #padelstore #padelgear #padellife #padeltraining',
    },
    'Padel One': {
      default:
        '#padel #PadelOne #padel1 #padeltournament #padelcommunity #padellife',
      Algarve:
        '#padel #PadelOne #Algarve #padel1 #padeltournament #padellife',
      Marbella:
        '#padel #PadelOne #Marbella #padel1 #padeltournament #padellife',
      Barcelona:
        '#padel #PadelOne #Barcelona #padel1 #padeltournament #padellife',
      General:
        '#padel #PadelOne #padel1 #padeltournament #padelcommunity #padellife',
    },
    SportsEvents: {
      default:
        '#padel #Sportsevents #padelcamp #padeltrip #padeltraining #clubcoach #padellife',
      Algarve:
        '#padel #Algarve #Sportsevents #padelcamp #Portugal #padeltrip #padeltraining #clubcoach #padellife',
      Marbella:
        '#padel #Marbella #Sportsevents #padelcamp #Spain #CostaDelSol #padeltrip #padeltraining #clubcoach',
      Barcelona:
        '#padel #Barcelona #Sportsevents #padelcamp #Spain #padeltrip #padeltraining #clubcoach #padellife',
      General:
        '#padel #Sportsevents #padelcamp #padeltrip #padeltraining #Iberia #clubcoach #padellife',
    },
  }

export function brandHashtags(brand: HubBrand, hub: SocialHub): string {
  const map = BRAND_HASHTAGS[brand]
  return map[hub] || map.default
}

export type BrandPromptProfile = {
  displayName: string
  systemTone: string
  languageHint: string
  ctaHint: string
}

export function brandPromptProfile(brand: HubBrand): BrandPromptProfile {
  switch (brand) {
    case 'BoostPadel':
      return {
        displayName: 'BoostPadel',
        systemTone:
          'Voice of BoostPadel — padel retail / gear / training products. Energetic, product-led, conversion-friendly without sounding spammy. Short punchy lines.',
        languageHint: 'Prefer Portuguese (Portugal) or bilingual PT/EN hooks when natural.',
        ctaHint: 'Soft CTA toward store.padel1.app / Boost gear when relevant.',
      }
    case 'Padel One':
      return {
        displayName: 'Padel One',
        systemTone:
          'Voice of Padel One (padel1.app) — community, tournaments, clubs, player app. Competitive, social, modern. Celebrate match day and club life.',
        languageHint: 'Prefer Portuguese (Portugal); English OK for international tournament vibe.',
        ctaHint: 'Soft CTA toward padel1.app / tournaments / community when relevant.',
      }
    case 'SportsEvents':
    default:
      return {
        displayName: 'SportsEvents',
        systemTone:
          'Voice of SportsEvents.app — Iberian padel training camps for clubs and academies (Algarve, Marbella, Barcelona). Confident, direct, premium B2B. Use rhythmic triads when natural (e.g. "Mornings of Evolution. Afternoons of Competition. Nights of Connection.").',
        languageHint: 'Write the slogan/caption in English (brand default) unless the briefing asks otherwise.',
        ctaHint: 'Soft CTA toward sportsevents.app camps / club immersion when relevant.',
      }
  }
}
