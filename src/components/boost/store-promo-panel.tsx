'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import QRCode from 'qrcode'
import { Copy, Printer } from 'lucide-react'
import { createStorePromo } from '@/lib/boost/actions-store-promo'
import type { StorePromoSummary } from '@/lib/boost/store-promo'
import { btnGhost, btnPrimary, fieldClass, Panel, StatusPill } from './ui'

export function StorePromoPanel({
  canWrite,
  initialPromos,
  listError,
}: {
  canWrite: boolean
  initialPromos: StorePromoSummary[]
  listError?: string | null
}) {
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState<string | null>(null)
  const [promos, setPromos] = useState(initialPromos)
  const [selected, setSelected] = useState<StorePromoSummary | null>(
    initialPromos[0] || null
  )
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)
  const [copies, setCopies] = useState(6)

  const storeUrl = selected?.storeUrl || ''

  useEffect(() => {
    let cancelled = false
    async function run() {
      if (!storeUrl) {
        setQrDataUrl(null)
        return
      }
      const dataUrl = await QRCode.toDataURL(storeUrl, {
        width: 512,
        margin: 2,
        color: { dark: '#0B1C2C', light: '#FFFFFF' },
      })
      if (!cancelled) setQrDataUrl(dataUrl)
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [storeUrl])

  const printTiles = useMemo(
    () => Array.from({ length: Math.max(1, Math.min(copies, 24)) }, (_, i) => i),
    [copies]
  )

  async function copyLink() {
    if (!storeUrl) return
    await navigator.clipboard.writeText(storeUrl)
    setOkMsg('Link copiado.')
  }

  function printSheet() {
    window.print()
  }

  return (
    <>
      <style jsx global>{`
        #store-promo-print {
          display: none;
        }
        @media print {
          body * {
            visibility: hidden;
          }
          #store-promo-print,
          #store-promo-print * {
            visibility: visible;
          }
          #store-promo-print {
            display: block !important;
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            background: white !important;
            color: black !important;
            padding: 12mm;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div className="no-print space-y-4">
        <div className="space-y-1">
          <h2 className="font-[family-name:var(--font-display)] text-xl font-bold">
            Promo QR (loja)
          </h2>
          <p className="max-w-2xl text-sm text-slate-400">
            Cria um cupão Stripe + código partilhado para{' '}
            <span className="text-cyan-300">store.padel1.app/?promo=…</span>. Um
            QR para todos; 1 uso por pessoa via email/telefone (não uses limite 1
            no Stripe).
          </p>
        </div>

        {canWrite && (
          <form
            className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950 p-5"
            action={(fd) => {
              start(async () => {
                setError(null)
                setOkMsg(null)
                const result = await createStorePromo(fd)
                if (!result.ok) {
                  setError(result.error)
                  return
                }
                setSelected(result.promo)
                setPromos((prev) => {
                  const without = prev.filter((p) => p.id !== result.promo.id)
                  return [result.promo, ...without]
                })
                setOkMsg(
                  result.reused
                    ? `Código ${result.promo.code} já existia — QR pronto.`
                    : `Código ${result.promo.code} criado.`
                )
              })
            }}
          >
            <h3 className="font-[family-name:var(--font-display)] text-lg font-bold">
              Criar promo
            </h3>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-xs font-bold uppercase text-slate-400">
                  Código
                </span>
                <input
                  name="code"
                  required
                  placeholder="TORNEIO20"
                  className={fieldClass}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-bold uppercase text-slate-400">
                  % desconto
                </span>
                <input
                  name="percent_off"
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  required
                  defaultValue={20}
                  className={fieldClass}
                />
              </label>
              <label className="block space-y-1 md:col-span-2">
                <span className="text-xs font-bold uppercase text-slate-400">
                  Etiqueta
                </span>
                <input
                  name="label"
                  required
                  placeholder="Torneio 20%"
                  className={fieldClass}
                />
              </label>
              <label className="block space-y-1 md:col-span-2">
                <span className="text-xs font-bold uppercase text-slate-400">
                  Máx. pessoas (opcional)
                </span>
                <input
                  name="max_people"
                  type="number"
                  min={1}
                  placeholder="500 (predefinido)"
                  className={fieldClass}
                />
                <span className="mt-1 block text-xs text-slate-500">
                  Limite total no Stripe. O «1× por pessoa» vem da tabela SE, não
                  deste campo.
                </span>
              </label>
            </div>
            {error && <p className="text-sm text-red-400">{error}</p>}
            {okMsg && <p className="text-sm text-cyan-300">{okMsg}</p>}
            <button type="submit" disabled={pending} className={btnPrimary}>
              {pending ? 'A criar…' : 'Criar e mostrar QR'}
            </button>
          </form>
        )}

        {listError && (
          <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
            {listError}
          </p>
        )}

        {selected && (
          <Panel className="p-5">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
              <div className="shrink-0">
                {qrDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={qrDataUrl}
                    alt={`QR ${selected.code}`}
                    className="h-48 w-48 rounded-lg border border-slate-800 bg-white p-2"
                  />
                ) : (
                  <div className="flex h-48 w-48 items-center justify-center rounded-lg border border-slate-800 text-sm text-slate-500">
                    A gerar QR…
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-[family-name:var(--font-display)] text-2xl font-bold text-cyan-300">
                    {selected.code}
                  </p>
                  <StatusPill active={selected.active} />
                  <span className="text-sm text-slate-400">
                    −{selected.percentOff}% · {selected.label}
                  </span>
                </div>
                <p className="break-all font-mono text-sm text-slate-200">
                  {storeUrl}
                </p>
                <p className="text-xs text-slate-500">
                  Usos Stripe: {selected.timesRedeemed}
                  {selected.maxRedemptions != null
                    ? ` / ${selected.maxRedemptions}`
                    : ' / ∞'}
                </p>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-bold uppercase text-slate-400">
                      Cópias na folha
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={copies}
                      onChange={(e) =>
                        setCopies(
                          Math.max(1, Math.min(24, Number(e.target.value) || 1))
                        )
                      }
                      className={`${fieldClass} w-24`}
                    />
                  </label>
                  <button type="button" className={btnGhost} onClick={copyLink}>
                    <Copy className="mr-1.5 h-4 w-4" />
                    Copiar link
                  </button>
                  <button
                    type="button"
                    className={btnPrimary}
                    onClick={printSheet}
                    disabled={!qrDataUrl}
                  >
                    <Printer className="mr-1.5 h-4 w-4" />
                    Imprimir folha
                  </button>
                </div>
              </div>
            </div>
          </Panel>
        )}

        <Panel>
          <div className="border-b border-slate-800 px-4 py-3">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-400">
              Códigos existentes
            </h3>
          </div>
          {promos.length === 0 ? (
            <p className="px-4 py-6 text-sm text-slate-500">
              Ainda não há promotion codes com % na conta Stripe SE.
            </p>
          ) : (
            <ul className="divide-y divide-slate-800">
              {promos.map((p) => {
                const active = selected?.id === p.id
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(p)
                        setOkMsg(null)
                        setError(null)
                      }}
                      className={`flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-900/80 ${
                        active ? 'bg-slate-900' : ''
                      }`}
                    >
                      <span className="font-bold text-cyan-300">{p.code}</span>
                      <span className="text-sm text-slate-300">
                        −{p.percentOff}%
                      </span>
                      <span className="text-xs text-slate-500">{p.label}</span>
                      <StatusPill active={p.active} />
                      <span className="ml-auto text-xs text-slate-500">
                        {p.timesRedeemed}
                        {p.maxRedemptions != null ? `/${p.maxRedemptions}` : ''}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      </div>

      <div id="store-promo-print">
        {selected && qrDataUrl && (
          <div>
            <h1
              style={{
                fontSize: '18pt',
                fontWeight: 700,
                marginBottom: '4mm',
                textAlign: 'center',
              }}
            >
              {selected.label} · {selected.code}
            </h1>
            <p
              style={{
                fontSize: '10pt',
                textAlign: 'center',
                marginBottom: '8mm',
              }}
            >
              {storeUrl}
            </p>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '8mm',
              }}
            >
              {printTiles.map((i) => (
                <div
                  key={i}
                  style={{
                    border: '1px solid #ccc',
                    borderRadius: '4mm',
                    padding: '4mm',
                    textAlign: 'center',
                    breakInside: 'avoid',
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrDataUrl}
                    alt=""
                    style={{
                      width: '42mm',
                      height: '42mm',
                      margin: '0 auto 3mm',
                    }}
                  />
                  <div style={{ fontWeight: 700, fontSize: '12pt' }}>
                    {selected.code}
                  </div>
                  <div style={{ fontSize: '8pt', marginTop: '1mm' }}>
                    −{selected.percentOff}% · store.padel1.app
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  )
}
