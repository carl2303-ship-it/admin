import { redirect } from 'next/navigation'
import { Panel, ErrorBanner } from '@/components/boost/ui'
import { SettingsPanel } from '@/components/padel1/settings-panel'
import { requireConfigOwner } from '@/lib/config/queries'
import { canWritePadel1, staffRole } from '@/lib/padel1/auth'
import { getSettings } from '@/lib/padel1/queries'

export default async function Padel1ConfiguracoesPage() {
  const gate = await requireConfigOwner()
  if (!gate.user) redirect('/login')
  if (!gate.allowed) return <ErrorBanner message={gate.error || 'Sem permissão'} />

  const write = canWritePadel1(staffRole(gate.staff, gate.isBootstrap))
  const settings = await getSettings()

  return (
    <div className="w-full space-y-5 animate-fade-up">
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight">
          Planos Padel1
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">
          Stripe é único (SportsEvents) e gere-se em Configuração.
        </p>
      </div>
      {settings.ok ? (
        <SettingsPanel plans={settings.data.plans} canWrite={write} />
      ) : (
        <Panel className="p-4 text-sm text-slate-400">
          {settings.error || 'Não foi possível carregar os planos.'}
        </Panel>
      )}
    </div>
  )
}
