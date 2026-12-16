'use server'

import { revalidatePath } from 'next/cache'
import { requireConfigOwner } from './queries'
import { upsertStoreEdgeSecrets } from './management-api'
import {
  EXPECTED_STRIPE_ACCOUNT_ID,
  STRIPE_ACCOUNT_NAME,
  lookupStripeAccount,
  writePadel1Stripe,
  writeSeStripeSettings,
} from './stripe-account'

export type StripeSaveResult = {
  ok: boolean
  error?: string
  results: { label: string; ok: boolean; detail: string }[]
}

function fail(error: string): StripeSaveResult {
  return { ok: false, error, results: [] }
}

/**
 * Guarda a conta Stripe SportsEvents nos três sítios: site/hub SE, Padel1 e
 * checkout da loja. Recusa chaves de qualquer outra conta. Não loga valores.
 */
export async function saveStripeAccount(
  formData: FormData
): Promise<StripeSaveResult> {
  const gate = await requireConfigOwner()
  if (!gate.allowed || !gate.user) return fail(gate.error || 'Sem permissão')

  const pk = String(formData.get('publishable_key') || '').trim()
  const sk = String(formData.get('secret_key') || '').trim()
  const whMain = String(formData.get('webhook_main') || '').trim()
  const whPadel1 = String(formData.get('webhook_padel1') || '').trim()

  if (!pk && !sk && !whMain && !whPadel1) {
    return fail('Preenche pelo menos um campo.')
  }
  if ((pk && !sk) || (!pk && sk)) {
    return fail('Chave pública e secreta têm de ser actualizadas juntas.')
  }
  if (pk && !/^pk_(live|test)_/.test(pk)) {
    return fail('A chave pública deve começar por pk_live_ ou pk_test_.')
  }
  if (sk && !/^(sk|rk)_(live|test)_/.test(sk)) {
    return fail('A chave secreta deve começar por sk_live_ ou sk_test_.')
  }
  if (pk && sk && pk.split('_')[1] !== sk.split('_')[1]) {
    return fail('Chave pública e secreta são de modos diferentes (live/test).')
  }
  for (const wh of [whMain, whPadel1]) {
    if (wh && !wh.startsWith('whsec_')) {
      return fail('Os webhooks devem começar por whsec_.')
    }
  }

  if (sk) {
    const account = await lookupStripeAccount(sk)
    if (account.state === 'invalid') {
      return fail('A Stripe recusou esta chave secreta.')
    }
    if (account.state === 'mismatch') {
      return fail(
        `Esta chave é de outra conta Stripe (${account.accountId}). Só usamos ${STRIPE_ACCOUNT_NAME} (${EXPECTED_STRIPE_ACCOUNT_ID}).`
      )
    }
  }

  const results: StripeSaveResult['results'] = []

  const seValues: Record<string, string> = {}
  if (pk) seValues.stripe_publishable_key = pk
  if (sk) seValues.stripe_secret_key = sk
  if (whMain) seValues.stripe_webhook_secret = whMain
  const se = await writeSeStripeSettings(seValues, gate.user.id)
  results.push({
    label: 'SportsEvents',
    ok: se.ok,
    detail: se.ok ? 'Guardado' : se.error,
  })

  const p1 = await writePadel1Stripe({
    pk: pk || undefined,
    sk: sk || undefined,
    webhook: whPadel1 || undefined,
  })
  results.push({
    label: 'Padel1',
    ok: p1.ok,
    detail: p1.ok ? 'Guardado' : p1.error,
  })

  const edgeSecrets: { name: string; value: string }[] = []
  if (sk) edgeSecrets.push({ name: 'STRIPE_SECRET_KEY', value: sk })
  if (whMain) edgeSecrets.push({ name: 'STRIPE_WEBHOOK_SECRET', value: whMain })
  if (edgeSecrets.length > 0) {
    const edge = await upsertStoreEdgeSecrets(edgeSecrets)
    results.push({
      label: 'Loja (store.padel1.app)',
      ok: edge.ok,
      detail: edge.ok ? 'Guardado' : edge.error,
    })
  }

  revalidatePath('/configuracao')
  const allOk = results.every((r) => r.ok)
  return {
    ok: allOk,
    error: allOk ? undefined : 'Alguns destinos falharam — vê abaixo.',
    results,
  }
}
