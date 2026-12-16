import { redirect } from 'next/navigation'
import { ErrorBanner, Panel, StatusPill } from '@/components/boost/ui'
import { StripeAccountForm } from '@/components/config/stripe-account-form'
import { requireConfigOwner } from '@/lib/config/queries'
import { getStripeAccountHealth } from '@/lib/config/stripe-account'

export const dynamic = 'force-dynamic'

export default async function ConfiguracaoPage() {
  const gate = await requireConfigOwner()
  if (!gate.user) redirect('/login')
  if (!gate.allowed) {
    return <ErrorBanner message={gate.error || 'Sem permissão'} />
  }

  const health = await getStripeAccountHealth()

  return (
    <div className="w-full space-y-5 animate-fade-up">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-cyan-400">
          Configuração
        </p>
        <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight">
          Stripe · {health.accountName}
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">
          Uma só conta Stripe para tudo: loja (store.padel1.app), Padel1 e
          SportsEvents.
        </p>
      </div>

      <div
        className={
          health.ok
            ? 'rounded-2xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-3 text-sm text-cyan-100'
            : 'rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100'
        }
      >
        {health.ok ? (
          <p className="font-semibold">
            OK — tudo na conta {health.accountName}.
          </p>
        ) : (
          <>
            <p className="font-semibold">Problema — corrige abaixo:</p>
            <ul className="mt-1 list-disc pl-5 text-xs">
              {health.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </>
        )}
      </div>

      <Panel>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-800 px-4 py-3 text-sm">
          <span className="font-bold text-white">Conta {health.accountName}</span>
          <span className="text-xs text-slate-500">{health.accountId}</span>
          {health.mode && (
            <span className="text-xs text-slate-400">
              Modo {health.mode === 'live' ? 'live' : 'test'}
            </span>
          )}
          {health.publishablePreview && (
            <span className="text-xs text-slate-400">
              PK {health.publishablePreview}
            </span>
          )}
        </div>
        <div className="divide-y divide-slate-800">
          {health.destinations.map((d) => (
            <div
              key={d.id}
              className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">{d.label}</p>
                <p className="text-xs text-slate-500">{d.detail}</p>
              </div>
              {d.state === 'unknown' ? (
                <span className="inline-flex rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-xs font-bold text-slate-400">
                  Não verificado
                </span>
              ) : (
                <StatusPill
                  active={d.state === 'ok'}
                  activeLabel="OK"
                  inactiveLabel="Problema"
                />
              )}
            </div>
          ))}
        </div>
      </Panel>

      <StripeAccountForm />

      <p className="text-xs text-slate-500">
        Chaves e webhooks no{' '}
        <a
          href="https://dashboard.stripe.com/apikeys"
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-cyan-400 hover:underline"
        >
          dashboard Stripe
        </a>
        . Ao guardar, a mesma conta é aplicada a SportsEvents, Padel1 e loja; o
        hub recusa chaves de qualquer outra conta.
      </p>
    </div>
  )
}
