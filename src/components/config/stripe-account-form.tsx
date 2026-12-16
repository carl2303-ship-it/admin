'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { btnPrimary, fieldClass, Panel } from '@/components/boost/ui'
import { saveStripeAccount, type StripeSaveResult } from '@/lib/config/actions'

function Field({
  label,
  name,
  placeholder,
  type = 'password',
  hint,
}: {
  label: string
  name: string
  placeholder: string
  type?: 'password' | 'text'
  hint?: string
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-bold uppercase text-slate-400">
        {label}
      </label>
      <input
        name={name}
        type={type}
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        className={fieldClass}
      />
      {hint ? <p className="mt-1 text-[11px] text-slate-500">{hint}</p> : null}
    </div>
  )
}

export function StripeAccountForm() {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [result, setResult] = useState<StripeSaveResult | null>(null)

  return (
    <Panel className="p-5">
      <h3 className="font-[family-name:var(--font-display)] text-lg font-bold">
        Actualizar chaves
      </h3>
      <p className="mt-1 text-sm text-slate-400">
        Só preenches se mudares de chaves. Campos vazios ficam como estão. Os
        valores guardados nunca são mostrados.
      </p>

      <form
        className="mt-5 space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          const form = e.currentTarget
          const fd = new FormData(form)
          start(async () => {
            const r = await saveStripeAccount(fd)
            setResult(r)
            if (r.ok) form.reset()
            router.refresh()
          })
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Chave pública (pk_…)"
            name="publishable_key"
            type="text"
            placeholder="pk_live_…"
          />
          <Field
            label="Chave secreta (sk_…)"
            name="secret_key"
            placeholder="sk_live_…"
          />
          <Field
            label="Webhook SportsEvents + Loja (whsec_…)"
            name="webhook_main"
            placeholder="whsec_…"
          />
          <Field
            label="Webhook Padel1 (whsec_…) — opcional"
            name="webhook_padel1"
            placeholder="whsec_…"
          />
        </div>
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? 'A guardar…' : 'Guardar'}
        </button>
      </form>

      {result && (
        <div
          className={
            result.ok
              ? 'mt-4 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-sm text-cyan-100'
              : 'mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100'
          }
        >
          {result.error && <p className="font-semibold">{result.error}</p>}
          {result.results.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-xs">
              {result.results.map((r) => (
                <li key={r.label}>
                  {r.ok ? 'OK' : 'Falhou'} · {r.label} — {r.detail}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Panel>
  )
}
