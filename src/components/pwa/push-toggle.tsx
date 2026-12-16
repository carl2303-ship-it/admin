'use client'

import { useCallback, useEffect, useState } from 'react'
import { Bell, BellOff } from 'lucide-react'
import { cn } from '@/lib/utils'

type State =
  | 'loading'
  | 'unsupported'
  | 'ios-install'
  | 'denied'
  | 'off'
  | 'on'
  | 'busy'

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
}

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  )
}

/** Activa/desactiva Web Push de novas encomendas neste dispositivo. */
export function PushToggle({
  className,
  compact = false,
}: {
  className?: string
  compact?: boolean
}) {
  const [state, setState] = useState<State>('loading')
  const [message, setMessage] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      setState(isIos() && !isStandalone() ? 'ios-install' : 'unsupported')
      return
    }
    if (Notification.permission === 'denied') {
      setState('denied')
      return
    }
    try {
      const reg = await navigator.serviceWorker.getRegistration('/')
      const sub = await reg?.pushManager.getSubscription()
      setState(sub && Notification.permission === 'granted' ? 'on' : 'off')
    } catch {
      setState('off')
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(() => void refresh(), 0)
    return () => clearTimeout(t)
  }, [refresh])

  async function enable() {
    setMessage(null)
    setState('busy')
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'denied' : 'off')
        return
      }
      const reg = await navigator.serviceWorker.register('/sw.js')
      await navigator.serviceWorker.ready
      const keyRes = await fetch('/api/push/subscribe')
      const keyJson = (await keyRes.json()) as {
        ok: boolean
        publicKey?: string
        error?: string
      }
      if (!keyJson.ok || !keyJson.publicKey) {
        throw new Error(keyJson.error || 'Sem chave de notificações')
      }
      const sub =
        (await reg.pushManager.getSubscription()) ||
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyJson.publicKey),
        }))
      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      })
      const json = (await res.json()) as { ok: boolean; error?: string }
      if (!json.ok) throw new Error(json.error || 'Falha ao guardar')
      setState('on')
      setMessage('Notificações activas.')
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Erro ao activar')
      await refresh()
    }
  }

  async function disable() {
    setState('busy')
    try {
      const reg = await navigator.serviceWorker.getRegistration('/')
      const sub = await reg?.pushManager.getSubscription()
      if (sub) {
        await fetch('/api/push/subscribe', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        })
        await sub.unsubscribe()
      }
    } finally {
      await refresh()
    }
  }

  async function sendTest() {
    setMessage(null)
    const res = await fetch('/api/push/test', { method: 'POST' })
    const json = (await res.json()) as {
      ok: boolean
      sent?: number
      error?: string
    }
    setMessage(
      json.ok ? `Teste enviado (${json.sent ?? 0} dispositivo(s)).` : json.error || 'Falha'
    )
  }

  if (state === 'loading') return null

  const btn =
    'inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition'

  if (state === 'unsupported') {
    return compact ? null : (
      <p className={cn('text-xs text-slate-500', className)}>
        Este navegador não suporta notificações push.
      </p>
    )
  }
  if (state === 'ios-install') {
    return compact ? null : (
      <p className={cn('max-w-xs text-xs text-amber-300/90', className)}>
        iPhone: Partilhar → «Adicionar ao ecrã principal», abre o PADEL HUB a
        partir do ícone e activa as notificações.
      </p>
    )
  }
  if (state === 'denied') {
    return compact ? null : (
      <p className={cn('max-w-xs text-xs text-amber-300/90', className)}>
        Notificações bloqueadas. Definições do telemóvel/navegador → PADEL HUB →
        permitir notificações.
      </p>
    )
  }

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      {state === 'on' ? (
        <>
          <button
            type="button"
            onClick={disable}
            className={cn(btn, 'border-emerald-500/40 text-emerald-300 hover:border-emerald-400')}
            title="Notificações de encomendas activas — tocar para desactivar"
          >
            <Bell className="h-4 w-4" />
            {compact ? null : 'Notificações activas'}
          </button>
          {!compact && (
            <button
              type="button"
              onClick={sendTest}
              className={cn(btn, 'border-slate-700 text-slate-300 hover:border-cyan-500/40')}
            >
              Enviar teste
            </button>
          )}
        </>
      ) : (
        <button
          type="button"
          onClick={enable}
          disabled={state === 'busy'}
          className={cn(btn, 'border-cyan-500/40 text-cyan-300 hover:border-cyan-400 disabled:opacity-50')}
        >
          <BellOff className="h-4 w-4" />
          {compact ? 'Alertas' : 'Ativar notificações de encomendas'}
        </button>
      )}
      {message && <span className="text-xs text-slate-400">{message}</span>}
    </div>
  )
}
