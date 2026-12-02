'use client'

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import {
  ImagePlus,
  Loader2,
  Megaphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react'
import { ImageUploadField } from '@/components/sportsevents/ImageUploadField'
import {
  SOCIAL_HUBS,
  type SocialHub,
} from '@/lib/sportsevents/content-automation/social-hubs'
import {
  SOCIAL_BRANDS,
  type SocialBrand,
  type SocialPostStatus,
} from '@/lib/sportsevents/content-automation/social-brands'

type SocialAsset = {
  id: string
  hub: SocialHub
  title: string
  image_url: string
  created_at: string
}

type SocialPost = {
  id: string
  slogan: string
  caption: string
  hub: SocialHub
  brand?: SocialBrand | string | null
  status?: SocialPostStatus | string | null
  scheduled_at?: string | null
  image_url: string
  instagram_published: boolean
  facebook_published: boolean
  errors: Record<string, string> | null
  created_at: string
}

const inputCls =
  'w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500/50'

function statusLabel(p: SocialPost): string {
  const s = p.status || (p.instagram_published || p.facebook_published ? 'published' : 'draft')
  if (s === 'scheduled' && p.scheduled_at) {
    return `Agendado · ${new Date(p.scheduled_at).toLocaleString('pt-PT')}`
  }
  if (s === 'draft') return 'Rascunho'
  if (s === 'published') return 'Publicado'
  return String(s)
}

export function SocialAdminPanel() {
  const [brand, setBrand] = useState<SocialBrand>('SportsEvents')
  const [hubFilter, setHubFilter] = useState<SocialHub | 'all'>('all')
  const [assets, setAssets] = useState<SocialAsset[]>([])
  const [posts, setPosts] = useState<SocialPost[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState<string | null>(null)
  const [migrationNeeded, setMigrationNeeded] = useState(false)

  const [libHub, setLibHub] = useState<SocialHub>('Algarve')
  const [libTitlePrefix, setLibTitlePrefix] = useState('')
  const [libBusy, setLibBusy] = useState(false)
  const [libProgress, setLibProgress] = useState<string | null>(null)
  const multiInputRef = useRef<HTMLInputElement>(null)

  const [topic, setTopic] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const [slogan, setSlogan] = useState('')
  const [extra, setExtra] = useState('')
  const [postHub, setPostHub] = useState<SocialHub>('Algarve')
  const [postImage, setPostImage] = useState('')
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null)
  const [pubIg, setPubIg] = useState(true)
  const [pubFb, setPubFb] = useState(true)
  const [scheduledAt, setScheduledAt] = useState('')
  const [pubBusy, setPubBusy] = useState(false)
  const [metaStatus, setMetaStatus] = useState<{
    missing?: string[]
    all_present?: boolean
    meta_page_token?: boolean
    meta_page_id?: boolean
    instagram_business_id?: boolean
    aliases_misnamed?: Array<{ found: string; useInstead: string }>
    env_ui_url?: string
    ready_for_facebook?: boolean
    ready_for_instagram?: boolean
  } | null>(null)

  const showDestination = brand === 'SportsEvents'

  const loadAssets = useCallback(async () => {
    const q =
      hubFilter === 'all' ? '' : `?hub=${encodeURIComponent(hubFilter)}`
    const res = await fetch(`/api/se/social/assets${q}`)
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || 'Erro ao carregar biblioteca')
    setAssets(data.assets || [])
  }, [hubFilter])

  const loadPosts = useCallback(async () => {
    const res = await fetch('/api/se/social/posts')
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || 'Erro ao carregar histórico')
    setPosts(data.posts || [])
    if (data.migration_needed) setMigrationNeeded(true)
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      await Promise.all([loadAssets(), loadPosts()])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao carregar')
    }
    setLoading(false)
  }, [loadAssets, loadPosts])

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/se/content/meta-status')
        if (!res.ok) return
        setMetaStatus(await res.json())
      } catch {
        // ignore
      }
    })()
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (brand !== 'SportsEvents') {
      setPostHub('General')
      setLibHub('General')
    }
  }, [brand])

  /** Handoff do Blog SE («Preparar → Redes & Meta»). */
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('hub-social-draft-from-blog')
      if (!raw) return
      sessionStorage.removeItem('hub-social-draft-from-blog')
      const draft = JSON.parse(raw) as {
        brand?: string
        hub?: string
        slogan?: string
        extra?: string
        image_url?: string
      }
      if (draft.brand && (SOCIAL_BRANDS as readonly string[]).includes(draft.brand)) {
        setBrand(draft.brand as SocialBrand)
      }
      if (draft.hub && (SOCIAL_HUBS as readonly string[]).includes(draft.hub)) {
        setPostHub(draft.hub as SocialHub)
      }
      if (draft.slogan) setSlogan(draft.slogan)
      if (draft.extra) setExtra(draft.extra)
      if (draft.image_url) setPostImage(draft.image_url)
      setOkMsg('Rascunho importado do Blog SE — revê e publica ou agenda.')
    } catch {
      // ignore
    }
  }, [])

  async function uploadFilesToLibrary(files: FileList | File[]) {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'))
    if (!list.length) {
      setError('Selecciona uma ou mais imagens (JPG, PNG, WebP, GIF).')
      return
    }

    setLibBusy(true)
    setError(null)
    setOkMsg(null)
    let ok = 0
    const failures: string[] = []
    const prefix = libTitlePrefix.trim()
    const hub = showDestination ? libHub : 'General'

    for (let i = 0; i < list.length; i++) {
      const file = list[i]
      setLibProgress(`A carregar ${i + 1}/${list.length}: ${file.name}`)
      try {
        const body = new FormData()
        body.append('file', file)
        body.append('kind', 'social')
        body.append('slug', hub.toLowerCase())
        const upRes = await fetch('/api/se/media/upload', {
          method: 'POST',
          body,
        })
        const upData = await upRes.json()
        if (!upRes.ok || !upData.url) {
          failures.push(`${file.name}: ${upData.error || 'upload falhou'}`)
          continue
        }

        const title =
          prefix ||
          file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()

        const saveRes = await fetch('/api/se/social/assets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            hub,
            title,
            image_url: upData.url,
            storage_path: upData.path || undefined,
          }),
        })
        const saveData = await saveRes.json()
        if (!saveRes.ok) {
          failures.push(`${file.name}: ${saveData.error || 'guardar falhou'}`)
          continue
        }
        ok += 1
      } catch {
        failures.push(`${file.name}: erro de rede`)
      }
    }

    setLibProgress(null)
    setLibBusy(false)
    if (multiInputRef.current) multiInputRef.current.value = ''

    if (ok > 0) {
      setOkMsg(
        `${ok} foto${ok === 1 ? '' : 's'} adicionada${ok === 1 ? '' : 's'}${
          showDestination ? ` a ${hub}` : ''
        }.`
      )
      await loadAssets()
    }
    if (failures.length) {
      setError(failures.slice(0, 5).join(' · ') + (failures.length > 5 ? '…' : ''))
    }
  }

  async function removeAsset(id: string) {
    if (!confirm('Remover esta foto da biblioteca?')) return
    setError(null)
    const res = await fetch(`/api/se/social/assets/${id}`, {
      method: 'DELETE',
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'Erro ao apagar')
      return
    }
    if (selectedAssetId === id) {
      setSelectedAssetId(null)
      setPostImage('')
    }
    await loadAssets()
  }

  function pickAsset(a: SocialAsset) {
    setSelectedAssetId(a.id)
    setPostImage(a.image_url)
    if (showDestination) setPostHub(a.hub)
  }

  async function generateAiCopy() {
    if (!topic.trim()) {
      setError('Escreve um tópico / briefing para a IA.')
      return
    }
    setAiBusy(true)
    setError(null)
    setOkMsg(null)
    try {
      const res = await fetch('/api/ai/generate-social', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim(),
          brand,
          hub: showDestination ? postHub : 'General',
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Erro ao gerar texto')
        return
      }
      setSlogan(String(data.slogan || ''))
      setExtra(String(data.extra || ''))
      setOkMsg('Texto gerado com IA — revê antes de publicar.')
    } catch {
      setError('Erro de rede ao gerar texto.')
    }
    setAiBusy(false)
  }

  async function submitPost(
    e: FormEvent | null,
    mode: 'publish' | 'schedule' | 'draft'
  ) {
    e?.preventDefault()
    if (!slogan.trim()) {
      setError('Escreve um slogan / texto curto.')
      return
    }
    if (!postImage.trim()) {
      setError('Escolhe uma imagem da biblioteca ou faz upload.')
      return
    }
    if (mode !== 'draft' && !pubIg && !pubFb) {
      setError('Selecciona Instagram e/ou Facebook.')
      return
    }
    if (mode === 'schedule' && !scheduledAt) {
      setError('Indica data/hora para agendar.')
      return
    }

    setPubBusy(true)
    setError(null)
    setOkMsg(null)
    const platforms: Array<'instagram' | 'facebook'> = []
    if (pubIg) platforms.push('instagram')
    if (pubFb) platforms.push('facebook')

    const resolvedMode: 'publish' | 'schedule' | 'draft' =
      mode === 'publish' && scheduledAt ? 'schedule' : mode

    try {
      const res = await fetch('/api/se/social/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slogan: slogan.trim(),
          extra: extra.trim() || undefined,
          hub: showDestination ? postHub : 'General',
          brand,
          image_url: postImage.trim(),
          asset_id: selectedAssetId || undefined,
          platforms,
          scheduled_at: scheduledAt
            ? new Date(scheduledAt).toISOString()
            : null,
          mode: resolvedMode,
        }),
      })
      const data = await res.json()
      if (data.migration_needed) setMigrationNeeded(true)

      if (resolvedMode === 'draft') {
        if (res.ok) {
          setOkMsg('Rascunho guardado.')
          setSlogan('')
          setExtra('')
          setTopic('')
          setScheduledAt('')
        } else {
          setError(data.error || 'Erro ao guardar rascunho')
        }
      } else if (resolvedMode === 'schedule') {
        if (res.ok) {
          setOkMsg(
            `Agendado para ${new Date(scheduledAt).toLocaleString('pt-PT')}.`
          )
          setSlogan('')
          setExtra('')
          setTopic('')
          setScheduledAt('')
        } else {
          setError(data.error || 'Erro ao agendar')
        }
      } else {
        const bits = [
          data.instagram_published ? 'Instagram OK' : null,
          data.facebook_published ? 'Facebook OK' : null,
        ].filter(Boolean)
        if (bits.length) setOkMsg(bits.join(' · '))
        const errs = [
          data.error,
          data.errors?.instagram,
          data.errors?.facebook,
        ].filter(Boolean)
        if (errs.length) setError(errs.join(' | '))
        if (!bits.length && !errs.length) {
          setError('Nada foi publicado.')
        }
        if (bits.length) {
          setSlogan('')
          setExtra('')
          setTopic('')
          setScheduledAt('')
        }
      }
      await loadPosts()
    } catch {
      setError('Erro de rede ao guardar / publicar.')
    }
    setPubBusy(false)
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-sm font-black text-white flex items-center gap-2">
          <Megaphone className="w-4 h-4 text-cyan-400" />
          Posts redes (sem blog)
        </h2>
        <p className="mt-1 text-[11px] text-slate-500 max-w-2xl">
          Slogans e fotos para Instagram + Facebook. Escolhe a marca, gera copy
          com IA, publica já ou agenda. Não cria artigo no blog.
        </p>
        {metaStatus && !metaStatus.all_present && (
          <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100 space-y-1">
            <p className="font-bold text-amber-200">
              Meta incompleto no runtime deste site
            </p>
            <p>
              Em falta:{' '}
              <code className="text-amber-50">
                {(metaStatus.missing || []).join(', ') || '—'}
              </code>
              . Tem de estar no Netlify{' '}
              <strong>admin-padel</strong> (não sportsevents), scope{' '}
              <strong>Production</strong> + All/Runtime, depois Clear cache and
              deploy.
            </p>
            {metaStatus.aliases_misnamed &&
              metaStatus.aliases_misnamed.length > 0 && (
                <p>
                  Nomes errados detectados:{' '}
                  {metaStatus.aliases_misnamed
                    .map((a) => `${a.found} → ${a.useInstead}`)
                    .join('; ')}
                </p>
              )}
            {metaStatus.env_ui_url && (
              <a
                href={metaStatus.env_ui_url}
                target="_blank"
                rel="noreferrer"
                className="inline-block text-cyan-300 underline"
              >
                Abrir env do admin-padel
              </a>
            )}
          </div>
        )}
        {metaStatus?.all_present && (
          <p className="mt-2 text-[10px] text-emerald-400/90">
            Meta env OK
            {metaStatus.ready_for_facebook === false
              ? ' · Facebook: verifica scopes/page id em /api/se/content/meta-status'
              : ''}
            {metaStatus.ready_for_instagram === false
              ? ' · Instagram: confirma INSTAGRAM_BUSINESS_ACCOUNT_ID'
              : ''}
          </p>
        )}
      </div>

      {/* Marca + destino */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
              Marca
            </span>
            <select
              className={inputCls}
              value={brand}
              onChange={(e) => setBrand(e.target.value as SocialBrand)}
            >
              {SOCIAL_BRANDS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>
          {showDestination ? (
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Destino (SportsEvents)
              </span>
              <select
                className={inputCls}
                value={postHub}
                onChange={(e) => setPostHub(e.target.value as SocialHub)}
              >
                {SOCIAL_HUBS.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="text-[11px] text-slate-500 self-end pb-2">
              Destino só aparece para SportsEvents. Post ao nível da marca{' '}
              {brand}.
            </p>
          )}
        </div>
      </section>

      {migrationNeeded && (
        <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-2">
          BD precisa da migration brand/status/scheduled_at — SQL em{' '}
          <code className="text-amber-100">docs/hub-119-social-brand-schedule.sql</code>{' '}
          (Supabase SE).
        </p>
      )}

      {error && (
        <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
          {error}
        </p>
      )}
      {okMsg && (
        <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-2">
          {okMsg}
        </p>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Biblioteca */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-4">
          <h3 className="text-xs font-black uppercase tracking-wider text-cyan-300">
            Biblioteca de fotos
          </h3>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {showDestination ? (
                <label className="block space-y-1">
                  <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                    Destino
                  </span>
                  <select
                    className={inputCls}
                    value={libHub}
                    onChange={(e) => setLibHub(e.target.value as SocialHub)}
                    disabled={libBusy}
                  >
                    {SOCIAL_HUBS.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <div />
              )}
              <label className="block space-y-1">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                  Prefixo título (opc.)
                </span>
                <input
                  className={inputCls}
                  value={libTitlePrefix}
                  onChange={(e) => setLibTitlePrefix(e.target.value)}
                  placeholder="ex. Court Algarve"
                  disabled={libBusy}
                />
              </label>
            </div>
            <label
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-2.5 text-xs font-bold text-cyan-300 hover:border-cyan-400/50 ${
                libBusy ? 'opacity-60 pointer-events-none' : ''
              }`}
            >
              {libBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              {libBusy
                ? libProgress || 'A carregar…'
                : 'Carregar várias fotos'}
              <input
                ref={multiInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                className="hidden"
                disabled={libBusy}
                onChange={(e) => {
                  const files = e.target.files
                  if (files?.length) void uploadFilesToLibrary(files)
                }}
              />
            </label>
            <p className="text-[10px] text-slate-500">
              Podes seleccionar várias imagens de uma vez
              {showDestination
                ? ' (biblioteca por destino Algarve / Marbella / Barcelona / General)'
                : ''}
              .
            </p>
            {libProgress && (
              <p className="text-[11px] text-cyan-300/80">{libProgress}</p>
            )}
          </div>

          {showDestination && (
            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setHubFilter('all')}
                className={`rounded-lg px-2.5 py-1 text-[10px] font-bold ${
                  hubFilter === 'all'
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                Todos
              </button>
              {SOCIAL_HUBS.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setHubFilter(h)}
                  className={`rounded-lg px-2.5 py-1 text-[10px] font-bold ${
                    hubFilter === h
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {h}
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <p className="text-[11px] text-slate-500">A carregar…</p>
          ) : assets.length === 0 ? (
            <p className="text-[11px] text-slate-500">
              Ainda sem fotos. Carrega imagens para a biblioteca.
            </p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-72 overflow-y-auto">
              {assets.map((a) => (
                <div
                  key={a.id}
                  className={`relative group rounded-xl overflow-hidden border ${
                    selectedAssetId === a.id
                      ? 'border-cyan-400 ring-1 ring-cyan-400/40'
                      : 'border-slate-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => pickAsset(a)}
                    className="block w-full aspect-square"
                    title={a.title || a.hub}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={a.image_url}
                      alt={a.title || a.hub}
                      className="h-full w-full object-cover"
                    />
                  </button>
                  <span className="absolute bottom-0 inset-x-0 bg-black/60 text-[9px] text-white px-1 py-0.5 truncate">
                    {a.hub}
                  </span>
                  <button
                    type="button"
                    onClick={() => void removeAsset(a.id)}
                    className="absolute top-1 right-1 rounded-md bg-black/60 p-1 text-rose-300 opacity-0 group-hover:opacity-100"
                    title="Remover"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Publicar */}
        <section className="rounded-2xl border border-cyan-500/20 bg-cyan-500/5 p-4 space-y-4">
          <h3 className="text-xs font-black uppercase tracking-wider text-cyan-300">
            Criar e publicar
          </h3>
          <form
            onSubmit={(e) => void submitPost(e, 'publish')}
            className="space-y-3"
          >
            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/50 p-3">
              <label className="block space-y-1">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                  Tópico / Briefing
                </span>
                <textarea
                  className={`${inputCls} min-h-[64px] resize-y`}
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="ex. Camp Algarve primavera — clubes Bélgica, foco manhãs de treino…"
                />
              </label>
              <button
                type="button"
                disabled={aiBusy || !topic.trim()}
                onClick={() => void generateAiCopy()}
                className="inline-flex items-center gap-2 rounded-xl border border-yellow-500/30 bg-yellow-500/10 hover:bg-yellow-500/15 disabled:opacity-50 text-yellow-200 font-bold text-xs px-3 py-2"
              >
                {aiBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {aiBusy ? 'A gerar…' : 'Gerar texto com IA'}
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Slogan / texto
              </span>
              <textarea
                className={`${inputCls} min-h-[88px] resize-y`}
                value={slogan}
                onChange={(e) => setSlogan(e.target.value)}
                placeholder="Mornings of Evolution. Afternoons of Competition. Nights of Connection."
                required
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Extra (opc. / hashtags)
              </span>
              <textarea
                className={`${inputCls} min-h-[56px] resize-y`}
                value={extra}
                onChange={(e) => setExtra(e.target.value)}
                placeholder="Linha de apoio ou hashtags…"
              />
            </label>

            <div className="space-y-2">
              <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Imagem do post
              </p>
              {postImage ? (
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={postImage}
                    alt=""
                    className="h-20 w-20 rounded-xl object-cover border border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setPostImage('')
                      setSelectedAssetId(null)
                    }}
                    className="text-[11px] text-slate-400 hover:text-white"
                  >
                    Limpar selecção
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <ImagePlus className="w-3.5 h-3.5" />
                  Clica numa foto da biblioteca ou faz upload abaixo.
                </p>
              )}
              <ImageUploadField
                label="Upload directo (sem guardar na biblioteca)"
                value={selectedAssetId ? '' : postImage}
                onChange={(url) => {
                  setSelectedAssetId(null)
                  setPostImage(url)
                }}
                kind="social"
                slug={(showDestination ? postHub : 'General').toLowerCase()}
                previewAspect="square"
              />
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-slate-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pubIg}
                  onChange={(e) => setPubIg(e.target.checked)}
                  className="rounded border-slate-600"
                />
                Instagram
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pubFb}
                  onChange={(e) => setPubFb(e.target.checked)}
                  className="rounded border-slate-600"
                />
                Facebook
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Agendar para (data/hora) — opc.
              </span>
              <input
                type="datetime-local"
                className={inputCls}
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
              />
              <span className="text-[10px] text-slate-500">
                Se preenchido, «Publicar» guarda como agendado (cron horário).
              </span>
            </label>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={pubBusy}
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 text-slate-950 font-bold text-xs px-4 py-2.5"
              >
                {pubBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Megaphone className="w-3.5 h-3.5" />
                )}
                {pubBusy
                  ? 'A processar…'
                  : scheduledAt
                    ? 'Agendar nas redes'
                    : 'Publicar nas redes'}
              </button>
              <button
                type="button"
                disabled={pubBusy}
                onClick={() => void submitPost(null, 'draft')}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-600 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-slate-200 font-bold text-xs px-4 py-2.5"
              >
                Guardar rascunho
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Histórico */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4 space-y-3">
        <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
          Histórico recente
        </h3>
        {posts.length === 0 ? (
          <p className="text-[11px] text-slate-500">Ainda sem posts só-redes.</p>
        ) : (
          <ul className="space-y-2">
            {posts.map((p) => (
              <li
                key={p.id}
                className="flex gap-3 items-start rounded-xl border border-slate-800 bg-slate-950/50 p-2.5"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.image_url}
                  alt=""
                  className="h-14 w-14 rounded-lg object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-white font-semibold line-clamp-2">
                    {p.slogan}
                  </p>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    {p.brand || 'SportsEvents'}
                    {p.brand === 'SportsEvents' || !p.brand
                      ? ` · ${p.hub}`
                      : ''}{' '}
                    · {statusLabel(p)} ·{' '}
                    {new Date(p.created_at).toLocaleString('pt-PT')} ·{' '}
                    {p.instagram_published ? 'IG✓' : 'IG✗'}{' '}
                    {p.facebook_published ? 'FB✓' : 'FB✗'}
                  </p>
                  {p.errors && (
                    <p className="text-[10px] text-rose-400 mt-0.5">
                      {Object.values(p.errors).join(' | ')}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
