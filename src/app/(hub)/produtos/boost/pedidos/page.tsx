import { redirect } from 'next/navigation'
import { requireBoostModule, canWriteBoost, staffRole } from '@/lib/boost/auth'
import { getOrderDetail, listOrders } from '@/lib/boost/queries'
import { deleteOrder } from '@/lib/boost/actions'
import { ActionButton } from '@/components/boost/action-buttons'
import { OrderStatusSelect } from '@/components/boost/order-status-select'
import { DigitalEmailPreviewButton } from '@/components/boost/digital-email-preview'
import { PushToggle } from '@/components/pwa/push-toggle'
import { orderLines, summarizeLines, variantLabel } from '@/lib/boost/order-items'
import type { BoostOrder } from '@/lib/boost/types'
import type { OrderLine } from '@/lib/boost/order-items'
import {
  ConfigBanner,
  ErrorBanner,
  Panel,
  TableShell,
  Th,
  Td,
} from '@/components/boost/ui'

export default async function BoostOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ detail?: string }>
}) {
  const { detail } = await searchParams
  const auth = await requireBoostModule()
  if (!auth.user) redirect('/login')
  if (auth.error && !auth.isBootstrap) {
    return <ErrorBanner message={auth.error} />
  }
  const write = canWriteBoost(staffRole(auth.staff, auth.isBootstrap))
  const result = await listOrders()

  if (!result.ok && result.missingConfig) {
    return <ConfigBanner message={result.error} />
  }
  if (!result.ok) return <ErrorBanner message={result.error} />

  const detailResult = detail ? await getOrderDetail(detail) : null

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-[family-name:var(--font-display)] text-xl font-bold">
          Pedidos
        </h2>
        {write && <DigitalEmailPreviewButton />}
      </div>
      <PushToggle />
      <Panel>
        <TableShell>
          <thead>
            <tr>
              <Th>Data</Th>
              <Th>Cliente</Th>
              <Th>Total</Th>
              <Th>Estado</Th>
              <Th>Acções</Th>
            </tr>
          </thead>
          <tbody>
            {result.data.length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-8 text-center text-slate-400"
                >
                  Nenhum pedido
                </td>
              </tr>
            )}
            {result.data.map((o) => (
              <tr key={o.id} className="hover:bg-slate-900/80">
                <Td className="whitespace-nowrap text-xs text-slate-400">
                  {new Date(o.created_at).toLocaleString('pt-PT')}
                </Td>
                <Td>
                  <p className="font-semibold">{o.customer_name || '—'}</p>
                  <p className="text-xs text-slate-500">{o.customer_email}</p>
                  {summarizeLines(orderLines(o)) && (
                    <p className="mt-1 text-xs text-cyan-200/80">
                      {summarizeLines(orderLines(o))}
                    </p>
                  )}
                </Td>
                <Td className="font-bold">
                  €{Number(o.total ?? 0).toFixed(2)}
                </Td>
                <Td>
                  {write ? (
                    <OrderStatusSelect orderId={o.id} status={o.status} />
                  ) : (
                    o.status
                  )}
                </Td>
                <Td>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`/produtos/boost/pedidos?detail=${o.id}`}
                      className="text-xs font-bold text-cyan-400 hover:underline"
                    >
                      Detalhe
                    </a>
                    {write && (
                      <ActionButton
                        label="Eliminar"
                        variant="danger"
                        confirm="Eliminar este pedido?"
                        action={deleteOrder.bind(null, o.id)}
                      />
                    )}
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      </Panel>

      {detail && detailResult?.ok && !detailResult.data && (
        <Panel className="p-5 text-sm text-slate-400">Pedido não encontrado.</Panel>
      )}
      {detail && detailResult?.ok && detailResult.data && (
        <OrderDetail
          order={detailResult.data.order}
          lines={orderLines(detailResult.data.order, detailResult.data.items)}
        />
      )}
    </div>
  )
}

function eur(n: number | null | undefined) {
  return `€${Number(n ?? 0).toFixed(2)}`
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-slate-100">{children || '—'}</dd>
    </div>
  )
}

function OrderDetail({ order, lines }: { order: BoostOrder; lines: OrderLine[] }) {
  const address = [
    order.shipping_address,
    [order.postal_code, order.city].filter(Boolean).join(' '),
    order.country,
  ]
    .filter(Boolean)
    .join(', ')
  const itemsTotal = lines.reduce((s, l) => s + (l.subtotal ?? 0), 0)
  const shipping = order.shipping_cost ?? null
  const isPickup = /levant|pick.?up|retira|recolha/i.test(order.shipping_method || '')

  return (
    <Panel className="space-y-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-[family-name:var(--font-display)] text-lg font-bold">
            Pedido {order.order_number || order.id.slice(0, 8)}
          </h3>
          <p className="text-xs text-slate-400">
            {new Date(order.created_at).toLocaleString('pt-PT')}
          </p>
        </div>
        <div className="text-right">
          <p className="text-2xl font-bold">{eur(order.total)}</p>
          <p className="text-xs uppercase tracking-wide text-amber-300">{order.status}</p>
        </div>
      </div>

      <div>
        <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">
          Produtos
        </h4>
        {lines.length === 0 ? (
          <p className="text-sm text-amber-300">
            Este pedido não tem linhas de produtos gravadas.
          </p>
        ) : (
          <ul className="divide-y divide-slate-800 rounded-xl border border-slate-800">
            {lines.map((l, i) => (
              <li key={i} className="flex justify-between gap-4 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {l.quantity}× {l.name}
                  </p>
                  {(variantLabel(l) || l.sku || l.type) && (
                    <p className="text-xs text-slate-400">
                      {[
                        l.color && `Cor: ${l.color}`,
                        l.size && `Tamanho: ${l.size}`,
                        l.sku && `SKU ${l.sku}`,
                        l.type === 'digital' && 'Digital',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-semibold">
                    {l.subtotal !== null ? eur(l.subtotal) : '—'}
                  </p>
                  {l.unitPrice !== null && l.quantity > 1 && (
                    <p className="text-xs text-slate-500">{eur(l.unitPrice)} cada</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        <dl className="mt-3 space-y-1 text-sm">
          <div className="flex justify-between text-slate-400">
            <dt>Produtos</dt>
            <dd>{eur(order.subtotal ?? itemsTotal)}</dd>
          </div>
          <div className="flex justify-between text-slate-400">
            <dt>Envio{order.shipping_method ? ` · ${order.shipping_method}` : ''}</dt>
            <dd>{shipping !== null ? eur(shipping) : '—'}</dd>
          </div>
          <div className="flex justify-between border-t border-slate-800 pt-1 font-bold">
            <dt>Total</dt>
            <dd>{eur(order.total)}</dd>
          </div>
        </dl>
      </div>

      <dl className="grid gap-4 sm:grid-cols-2">
        <Field label="Cliente">
          {order.customer_name}
          <br />
          <span className="text-slate-400">{order.customer_email}</span>
          {order.customer_phone && (
            <>
              <br />
              <a href={`tel:${order.customer_phone}`} className="text-cyan-400">
                {order.customer_phone}
              </a>
            </>
          )}
          {order.customer_nif && (
            <>
              <br />
              <span className="text-slate-400">NIF {order.customer_nif}</span>
            </>
          )}
        </Field>
        <Field label={isPickup ? 'Levantamento' : 'Entrega'}>
          {order.shipping_method}
          {address && (
            <>
              <br />
              <span className="text-slate-300">{address}</span>
            </>
          )}
        </Field>
        <Field label="Pagamento">
          {order.payment_method || 'stripe'} · {order.status}
          {order.stripe_session_id ? (
            <>
              <br />
              <a
                href={`https://dashboard.stripe.com/checkout/sessions/${order.stripe_session_id}`}
                target="_blank"
                rel="noreferrer"
                className="break-all text-xs text-cyan-400 hover:underline"
              >
                {order.stripe_session_id}
              </a>
            </>
          ) : (
            <>
              <br />
              <span className="text-xs text-amber-300">
                Sem sessão Stripe associada (webhook ainda não confirmou o pagamento)
              </span>
            </>
          )}
        </Field>
        <Field label="Notas do cliente">{order.notes}</Field>
      </dl>
    </Panel>
  )
}
