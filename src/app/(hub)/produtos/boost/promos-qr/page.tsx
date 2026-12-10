import { redirect } from 'next/navigation'
import { requireBoostModule, canWriteBoost, staffRole } from '@/lib/boost/auth'
import { listStorePromos } from '@/lib/boost/actions-store-promo'
import { StorePromoPanel } from '@/components/boost/store-promo-panel'
import { ErrorBanner } from '@/components/boost/ui'

export default async function BoostStorePromosQrPage() {
  const auth = await requireBoostModule()
  if (!auth.user) redirect('/login')
  if (auth.error && !auth.isBootstrap) {
    return <ErrorBanner message={auth.error} />
  }

  const write = canWriteBoost(staffRole(auth.staff, auth.isBootstrap))
  const listed = await listStorePromos()

  return (
    <StorePromoPanel
      canWrite={write}
      initialPromos={listed.ok ? listed.promos : []}
      listError={listed.ok ? null : listed.error}
    />
  )
}
