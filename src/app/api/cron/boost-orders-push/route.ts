import { NextResponse } from 'next/server'
import { createBoostServiceClient } from '@/lib/supabase/admin'
import { orderLines, summarizeLines } from '@/lib/boost/order-items'
import {
  claimOrderNotification,
  listSubscriptions,
  releaseOrderNotification,
  sendToAll,
} from '@/lib/push/store'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 30

/** Só pedidos pagos recentes — evita avalanche de pedidos antigos. */
const WINDOW_MS = 12 * 60 * 60 * 1000

function authorize(req: Request): boolean {
  const secret =
    process.env.BOOST_ORDERS_PUSH_CRON_SECRET ||
    process.env.SOCIAL_SCHEDULE_CRON_SECRET ||
    process.env.SAAS_RENEWAL_CRON_SECRET ||
    process.env.CRON_SECRET
  if (!secret) return process.env.NODE_ENV !== 'production'
  const header = req.headers.get('authorization') || ''
  const bearer = header.startsWith('Bearer ') ? header.slice(7) : ''
  const query = new URL(req.url).searchParams.get('secret') || ''
  return bearer === secret || query === secret
}

function eur(n: number): string {
  return `€${n.toFixed(2).replace('.', ',')}`
}

/**
 * Pedidos pagos da loja (status=paid, definido pelo webhook Stripe) ainda não
 * notificados → Web Push para todos os dispositivos do Admin com notificações.
 */
export async function POST(req: Request) {
  if (!authorize(req)) {
    return NextResponse.json({ ok: false, error: 'Não autorizado' }, { status: 401 })
  }

  const client = createBoostServiceClient()
  if (!client) {
    return NextResponse.json(
      { ok: false, error: 'Service role SE em falta' },
      { status: 503 }
    )
  }

  try {
    const subs = await listSubscriptions()
    if (subs.length === 0) {
      return NextResponse.json({ ok: true, skipped: 'sem dispositivos subscritos' })
    }

    const since = new Date(Date.now() - WINDOW_MS).toISOString()
    const { data, error } = await client
      .from('orders')
      .select(
        'id, order_number, customer_name, total, status, items, shipping_method, created_at'
      )
      .eq('status', 'paid')
      .gte('created_at', since)
      .order('created_at', { ascending: true })
      .limit(20)

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
    }

    let notified = 0
    for (const o of data || []) {
      const id = String(o.id)
      if (!(await claimOrderNotification(id))) continue

      const lines = orderLines({ items: o.items })
      const what = summarizeLines(lines)
      const who = String(o.customer_name || 'Cliente')
      const result = await sendToAll({
        title: `Nova encomenda paga · ${eur(Number(o.total || 0))}`,
        body: [who, what, o.shipping_method].filter(Boolean).join(' — '),
        url: `/produtos/boost/pedidos?detail=${id}`,
        tag: `order-${id}`,
      })

      if (result.sent === 0 && result.failed > 0) {
        await releaseOrderNotification(id)
      } else {
        notified++
      }
    }

    return NextResponse.json({ ok: true, notified, checked: (data || []).length })
  } catch (e) {
    console.error('[boost-orders-push]', e)
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : 'erro' },
      { status: 500 }
    )
  }
}
