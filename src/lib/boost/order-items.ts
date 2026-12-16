import type { BoostOrder, BoostOrderItem } from '@/lib/boost/types'

export type OrderLine = {
  name: string
  quantity: number
  unitPrice: number | null
  subtotal: number | null
  color: string | null
  size: string | null
  sku: string | null
  type: string | null
}

type RawLine = Record<string, unknown>

function str(v: unknown): string | null {
  const s = typeof v === 'string' ? v.trim() : ''
  return s || null
}

function num(v: unknown): number | null {
  const n = Number(v)
  return Number.isFinite(n) && v !== null && v !== '' ? n : null
}

function fromRaw(raw: RawLine): OrderLine {
  const quantity = num(raw.quantity) ?? 1
  const unit = num(raw.price) ?? num(raw.product_price)
  return {
    name: str(raw.name) || str(raw.product_name) || str(raw.productId) || str(raw.product_id) || str(raw.id) || 'Produto',
    quantity,
    unitPrice: unit,
    subtotal: num(raw.subtotal) ?? (unit !== null ? unit * quantity : null),
    color: str(raw.color),
    size: str(raw.size),
    sku: str(raw.sku),
    type: str(raw.type),
  }
}

/**
 * Linhas do pedido: `orders.items` (jsonb gravado pelo checkout, inclui
 * cor/tamanho/SKU) com fallback para a tabela `order_items`.
 */
export function orderLines(
  order: Pick<BoostOrder, 'items'>,
  itemRows: BoostOrderItem[] = []
): OrderLine[] {
  const embedded = Array.isArray(order.items) ? (order.items as RawLine[]) : []
  if (embedded.length > 0) return embedded.map(fromRaw)
  return itemRows.map((r) => fromRaw(r as unknown as RawLine))
}

export function variantLabel(line: Pick<OrderLine, 'color' | 'size'>): string {
  return [line.color, line.size].filter(Boolean).join(' / ')
}

/** "2× Raquete X (Azul / M), 1× Bola" — para listas e notificações. */
export function summarizeLines(lines: OrderLine[], max = 3): string {
  const parts = lines.slice(0, max).map((l) => {
    const v = variantLabel(l)
    return `${l.quantity}× ${l.name}${v ? ` (${v})` : ''}`
  })
  if (lines.length > max) parts.push(`+${lines.length - max}`)
  return parts.join(', ')
}
