import { createHash } from 'node:crypto'
import { getStore } from '@netlify/blobs'
import * as webpush from 'web-push'

export type PushSubscriptionJSON = {
  endpoint: string
  keys: { p256dh: string; auth: string }
  expirationTime?: number | null
}

type StoredSub = {
  subscription: PushSubscriptionJSON
  userId: string | null
  userAgent: string | null
  createdAt: string
}

type Vapid = { publicKey: string; privateKey: string }

function store() {
  return getStore({ name: 'hub-push', consistency: 'strong' })
}

function subKey(endpoint: string): string {
  return `subs/${createHash('sha256').update(endpoint).digest('hex').slice(0, 32)}`
}

function vapidSubject(): string {
  return (
    process.env.PUSH_VAPID_SUBJECT ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    'https://admin.sportsevents.app'
  )
}

/**
 * Chaves VAPID: env (PUSH_VAPID_PUBLIC_KEY/PUSH_VAPID_PRIVATE_KEY) ou geradas
 * uma vez e guardadas em Netlify Blobs (sem config manual para Carlos).
 */
export async function getVapid(): Promise<Vapid> {
  const envPub = process.env.PUSH_VAPID_PUBLIC_KEY
  const envPriv = process.env.PUSH_VAPID_PRIVATE_KEY
  if (envPub && envPriv) return { publicKey: envPub, privateKey: envPriv }

  const s = store()
  const existing = (await s.get('vapid', { type: 'json' })) as Vapid | null
  if (existing?.publicKey && existing?.privateKey) return existing

  const keys = webpush.generateVAPIDKeys()
  const { modified } = await s.setJSON('vapid', keys, { onlyIfNew: true })
  if (modified) return keys
  const winner = (await s.get('vapid', { type: 'json' })) as Vapid | null
  return winner || keys
}

export async function saveSubscription(
  subscription: PushSubscriptionJSON,
  meta: { userId: string | null; userAgent: string | null }
) {
  const value: StoredSub = {
    subscription,
    userId: meta.userId,
    userAgent: meta.userAgent,
    createdAt: new Date().toISOString(),
  }
  await store().setJSON(subKey(subscription.endpoint), value)
}

export async function removeSubscription(endpoint: string) {
  await store().delete(subKey(endpoint))
}

export async function listSubscriptions(): Promise<
  { key: string; sub: StoredSub }[]
> {
  const s = store()
  const { blobs } = await s.list({ prefix: 'subs/' })
  const out: { key: string; sub: StoredSub }[] = []
  for (const b of blobs) {
    const sub = (await s.get(b.key, { type: 'json' })) as StoredSub | null
    if (sub?.subscription?.endpoint) out.push({ key: b.key, sub })
  }
  return out
}

/** Marca pedido como notificado; false se outro run já o fez. */
export async function claimOrderNotification(orderId: string): Promise<boolean> {
  const { modified } = await store().setJSON(
    `notified/${orderId}`,
    { at: new Date().toISOString() },
    { onlyIfNew: true }
  )
  return modified
}

export async function releaseOrderNotification(orderId: string) {
  await store().delete(`notified/${orderId}`)
}

export type PushPayload = {
  title: string
  body: string
  url: string
  tag?: string
}

export async function sendToAll(
  payload: PushPayload
): Promise<{ sent: number; removed: number; failed: number; subscribers: number }> {
  const vapid = await getVapid()
  webpush.setVapidDetails(vapidSubject(), vapid.publicKey, vapid.privateKey)

  const subs = await listSubscriptions()
  let sent = 0
  let removed = 0
  let failed = 0
  const body = JSON.stringify(payload)

  await Promise.all(
    subs.map(async ({ key, sub }) => {
      try {
        await webpush.sendNotification(sub.subscription, body, { TTL: 60 * 60 * 24 })
        sent++
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) {
          await store().delete(key)
          removed++
        } else {
          failed++
          console.error('[push] envio falhou', status, (e as Error).message)
        }
      }
    })
  )

  return { sent, removed, failed, subscribers: subs.length }
}
