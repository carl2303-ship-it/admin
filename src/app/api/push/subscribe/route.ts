import { NextResponse } from 'next/server'
import { requireBoostModule } from '@/lib/boost/auth'
import {
  getVapid,
  removeSubscription,
  saveSubscription,
  type PushSubscriptionJSON,
} from '@/lib/push/store'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

async function guard() {
  const auth = await requireBoostModule()
  if (!auth.user || auth.error) {
    return {
      auth: null,
      res: NextResponse.json(
        { ok: false, error: auth.error || 'Não autenticado' },
        { status: auth.status || 401 }
      ),
    }
  }
  return { auth, res: null }
}

function storageError(e: unknown) {
  return NextResponse.json(
    {
      ok: false,
      error: `Armazenamento de notificações indisponível: ${
        e instanceof Error ? e.message : 'erro'
      }`,
    },
    { status: 503 }
  )
}

/** Chave pública VAPID para o browser criar a subscrição. */
export async function GET() {
  const g = await guard()
  if (g.res) return g.res
  try {
    const { publicKey } = await getVapid()
    return NextResponse.json({ ok: true, publicKey })
  } catch (e) {
    return storageError(e)
  }
}

export async function POST(req: Request) {
  const g = await guard()
  if (g.res) return g.res
  const body = (await req.json().catch(() => null)) as {
    subscription?: PushSubscriptionJSON
  } | null
  const sub = body?.subscription
  if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
    return NextResponse.json(
      { ok: false, error: 'Subscrição inválida' },
      { status: 400 }
    )
  }
  try {
    await saveSubscription(sub, {
      userId: g.auth?.user?.id ?? null,
      userAgent: req.headers.get('user-agent'),
    })
    return NextResponse.json({ ok: true })
  } catch (e) {
    return storageError(e)
  }
}

export async function DELETE(req: Request) {
  const g = await guard()
  if (g.res) return g.res
  const body = (await req.json().catch(() => null)) as {
    endpoint?: string
  } | null
  if (!body?.endpoint) {
    return NextResponse.json({ ok: false, error: 'endpoint em falta' }, { status: 400 })
  }
  try {
    await removeSubscription(body.endpoint)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return storageError(e)
  }
}
