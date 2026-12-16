import { NextResponse } from 'next/server'
import { requireBoostModule } from '@/lib/boost/auth'
import { sendToAll } from '@/lib/push/store'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Envia uma notificação de teste a todos os dispositivos subscritos. */
export async function POST() {
  const auth = await requireBoostModule()
  if (!auth.user || auth.error) {
    return NextResponse.json(
      { ok: false, error: auth.error || 'Não autenticado' },
      { status: auth.status || 401 }
    )
  }
  try {
    const result = await sendToAll({
      title: 'PADEL HUB · teste',
      body: 'Notificações de pedidos da loja activas neste dispositivo.',
      url: '/produtos/boost/pedidos',
      tag: 'push-test',
    })
    return NextResponse.json({ ok: true, ...result })
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : 'erro' },
      { status: 503 }
    )
  }
}
