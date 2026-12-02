/**
 * Marcas do hub (Social, Blog SE, etc.).
 * Source of truth partilhado — não duplicar listas noutros módulos.
 *
 * Valores canónicos: BoostPadel | Padel One | SportsEvents
 */
export const HUB_BRANDS = [
  'BoostPadel',
  'Padel One',
  'SportsEvents',
] as const

export type HubBrand = (typeof HUB_BRANDS)[number]

export function isHubBrand(v: string): v is HubBrand {
  return (HUB_BRANDS as readonly string[]).includes(v)
}

/** Alias estáveis para o módulo Social (mesmos valores). */
export const SOCIAL_BRANDS = HUB_BRANDS
export type SocialBrand = HubBrand
export const isSocialBrand = isHubBrand

export function brandPublicLink(brand: HubBrand): string {
  switch (brand) {
    case 'BoostPadel':
      return 'https://store.padel1.app'
    case 'Padel One':
      return 'https://padel1.app'
    case 'SportsEvents':
    default:
      return 'https://sportsevents.app'
  }
}
