import { requireHubStaff } from '@/lib/auth/hub-auth'
import type { HubRole } from '@/lib/auth/roles'

function isOwner(
  role: HubRole | 'bootstrap' | undefined,
  isBootstrap: boolean
): boolean {
  return isBootstrap || role === 'owner'
}

export async function requireConfigOwner() {
  const auth = await requireHubStaff()
  if (!auth.user) {
    return { ...auth, allowed: false as const, error: 'Não autenticado' }
  }
  if (auth.error && !auth.isBootstrap) {
    return { ...auth, allowed: false as const }
  }
  const role = auth.isBootstrap ? 'bootstrap' : auth.staff?.role
  if (!isOwner(role, auth.isBootstrap)) {
    return {
      ...auth,
      allowed: false as const,
      error: 'Só owners acedem a Configuração.',
    }
  }
  return { ...auth, allowed: true as const, error: null }
}
