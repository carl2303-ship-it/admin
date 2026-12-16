/**
 * Netlify Scheduled Function — a cada minuto verifica pedidos pagos da loja
 * (store.padel1.app) e envia Web Push para o Admin (PWA).
 * Invoca `/api/cron/boost-orders-push`.
 *
 * Auth: BOOST_ORDERS_PUSH_CRON_SECRET | SOCIAL_SCHEDULE_CRON_SECRET |
 * SAAS_RENEWAL_CRON_SECRET | CRON_SECRET (o mesmo já usado nos outros crons).
 */
export default async () => {
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.URL ||
    process.env.DEPLOY_PRIME_URL ||
    'https://admin.sportsevents.app'
  ).replace(/\/$/, '')

  const secret =
    process.env.BOOST_ORDERS_PUSH_CRON_SECRET ||
    process.env.SOCIAL_SCHEDULE_CRON_SECRET ||
    process.env.SAAS_RENEWAL_CRON_SECRET ||
    process.env.CRON_SECRET ||
    ''

  if (!secret) {
    console.error('[boost-orders-push-cron] CRON secret em falta')
    return new Response(JSON.stringify({ ok: false, error: 'CRON secret em falta' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const res = await fetch(`${siteUrl}/api/cron/boost-orders-push`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${secret}` },
  })
  const text = await res.text()
  console.log('[boost-orders-push-cron]', res.status, text)
  return new Response(text, {
    status: res.ok ? 200 : 502,
    headers: { 'Content-Type': 'application/json' },
  })
}

export const config = {
  schedule: '* * * * *',
}
