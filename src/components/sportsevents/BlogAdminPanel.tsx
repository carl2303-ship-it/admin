'use client'

import { FormEvent, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import {
  CheckCircle2,
  ExternalLink,
  Megaphone,
  Newspaper,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react'
import {
  BLOG_CATEGORIES,
  BLOG_SITES,
  BLOG_SITE_LABELS,
  blogPublicUrl,
  type BlogCategory,
  type BlogSite,
} from '@/lib/sportsevents/blog-shared'
import { ImageUploadField } from '@/components/sportsevents/ImageUploadField'
import { ensureBlogHtml } from '@/lib/sportsevents/blog-html'
import {
  countInlineDataImages,
  dataUrlToFile,
  hasInlineDataImages,
  replaceInlineDataImages,
  uploadInlineImageViaMediaApi,
} from '@/lib/sportsevents/blog-inline-images'
import {
  HUB_BRANDS,
  type HubBrand,
} from '@/lib/sportsevents/hub-brands'

const SOCIAL_DRAFT_KEY = 'hub-social-draft-from-blog'

function BlogContentPreview({ content }: { content: string }) {
  const html = ensureBlogHtml(content)
  return (
    <div
      className="blog-prose text-sm leading-relaxed text-slate-300 max-h-[320px] overflow-y-auto"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

const inputCls =
  'w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500/50'

type AdminPost = {
  id: string
  title: string
  slug: string
  excerpt: string
  content: string
  cover_image: string | null
  category: BlogCategory
  site: BlogSite
  meta_title: string | null
  meta_description: string | null
  published_at: string | null
  author_name: string
  updated_at?: string
}

type FormState = {
  title: string
  slug: string
  excerpt: string
  content: string
  cover_image: string
  category: BlogCategory
  site: BlogSite
  meta_title: string
  meta_description: string
  author_name: string
  published: boolean
  social_caption: string
}

function emptyForm(): FormState {
  return {
    title: '',
    slug: '',
    excerpt: '',
    content: '',
    cover_image: '',
    category: 'Guides',
    site: 'se',
    meta_title: '',
    meta_description: '',
    author_name: 'SportsEvents Editorial',
    published: false,
    social_caption: '',
  }
}

function normalizeSite(value: string | null | undefined): BlogSite {
  return value === 'padel1' ? 'padel1' : 'se'
}

function postToForm(p: AdminPost, caption = ''): FormState {
  return {
    title: p.title,
    slug: p.slug,
    excerpt: p.excerpt || '',
    content: p.content || '',
    cover_image: p.cover_image || '',
    category: p.category,
    site: normalizeSite(p.site),
    meta_title: p.meta_title || '',
    meta_description: p.meta_description || '',
    author_name: p.author_name || 'SportsEvents Team',
    published: Boolean(p.published_at),
    social_caption: caption,
  }
}

function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
}

export function BlogAdminPanel() {
  const [posts, setPosts] = useState<AdminPost[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm())
  const [listFilter, setListFilter] = useState<'all' | BlogSite>('all')
  const [saving, setSaving] = useState(false)
  const [aiTopic, setAiTopic] = useState('')
  const [aiDestination, setAiDestination] = useState<
    'Marbella' | 'Algarve' | 'Barcelona'
  >('Algarve')
  const [aiBusy, setAiBusy] = useState(false)
  const [socialBrand, setSocialBrand] = useState<HubBrand>('SportsEvents')
  const [pubIg, setPubIg] = useState(false)
  const [pubFb, setPubFb] = useState(false)
  const [metaReady, setMetaReady] = useState<{
    ready_for_facebook: boolean
    ready_for_instagram: boolean
    meta_page_token: boolean
    meta_page_id: boolean
    instagram_business_id: boolean
    has_pages_manage_posts?: boolean
    has_pages_read_engagement?: boolean
    token_type?: string | null
    token_page_name?: string | null
    token_page_id?: string | null
    configured_page_id?: string | null
    page_id_matches_token?: boolean
    scopes?: string[]
  } | null>(null)
  const [socialBusy, setSocialBusy] = useState(false)
  const [captionBusy, setCaptionBusy] = useState(false)
  /** Site original ao abrir o editor — para avisar que mudar «Publicar em» move o artigo. */
  const [originalSite, setOriginalSite] = useState<BlogSite | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/se/blog')
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Erro ao carregar posts')
        setLoading(false)
        return
      }
      setPosts(
        (data.posts || []).map((p: AdminPost) => ({
          ...p,
          site: normalizeSite(p.site),
        }))
      )
    } catch {
      setError('Erro de rede ao carregar o blog.')
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
    void (async () => {
      try {
        const res = await fetch('/api/se/content/meta-status')
        if (!res.ok) return
        setMetaReady(await res.json())
      } catch {
        // ignore
      }
    })()
  }, [load])

  function startCreate() {
    setEditingId(null)
    setOriginalSite(null)
    setForm(emptyForm())
    setOkMsg(null)
    setError(null)
  }

  function startEdit(p: AdminPost) {
    const site = normalizeSite(p.site)
    setEditingId(p.id)
    setOriginalSite(site)
    setForm(postToForm(p, form.social_caption))
    setOkMsg(null)
    setError(null)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setOkMsg(null)

    const slug = form.slug.trim() || slugify(form.title)
    let content = form.content
    let cover_image = form.cover_image
    let inlineNote = ''

    try {
      // Crítico para Netlify 413 (~6 MB): tirar data:image do body antes do PUT.
      const inlineCount =
        countInlineDataImages(content) +
        (hasInlineDataImages(cover_image) ? 1 : 0)
      if (inlineCount > 0) {
        setOkMsg(
          `A enviar ${inlineCount} imagem(ns) inline para o Storage…`
        )
        const rewritten = await replaceInlineDataImages(
          content,
          async (img) =>
            uploadInlineImageViaMediaApi({
              ...img,
              slug,
            })
        )
        content = rewritten.html

        if (cover_image.startsWith('data:image/')) {
          const file = dataUrlToFile(cover_image, `cover-${slug}`)
          if (file) {
            const body = new FormData()
            body.append('file', file)
            body.append('kind', 'blog')
            body.append('slug', slug)
            const up = await fetch('/api/se/media/upload', {
              method: 'POST',
              body,
            })
            const upData = await up.json()
            if (!up.ok || !upData.url) {
              throw new Error(
                upData.error || 'Falha no upload da capa (base64).'
              )
            }
            cover_image = String(upData.url)
          }
        }

        inlineNote =
          rewritten.replaced > 0
            ? ` ${rewritten.replaced} imagem(ns) inline → Storage.`
            : ''
        setForm((f) => ({ ...f, content, cover_image }))
      }

      const payload = {
        title: form.title,
        slug,
        excerpt: form.excerpt,
        content,
        cover_image,
        category: form.category,
        site: form.site,
        meta_title: form.meta_title,
        meta_description: form.meta_description,
        author_name: form.author_name,
        published: form.published,
      }

      const res = await fetch(
        editingId ? `/api/se/blog/${editingId}` : '/api/se/blog',
        {
          method: editingId ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      )

      if (res.status === 413) {
        setError(
          'Pedido demasiado grande (413). Tira imagens coladas em base64 do conteúdo — usa «Carregar imagem» na capa; o Hub já tenta enviar inline para o Storage automaticamente. Se persistir, reduz imagens no artigo.'
        )
        setSaving(false)
        return
      }

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(
          (data as { error?: string }).error ||
            `Erro ao guardar (${res.status})`
        )
        setSaving(false)
        return
      }
      const savedSite = normalizeSite(
        (data as { post: AdminPost }).post.site
      )
      const moved =
        Boolean(editingId) &&
        originalSite != null &&
        originalSite !== savedSite
      setOkMsg(
        (moved
          ? `Artigo movido para ${BLOG_SITE_LABELS[savedSite]} (saiu de ${BLOG_SITE_LABELS[originalSite]}).`
          : editingId
            ? 'Artigo atualizado.'
            : 'Artigo criado.') + inlineNote
      )
      setEditingId((data as { post: AdminPost }).post.id)
      setOriginalSite(savedSite)
      setForm(
        postToForm((data as { post: AdminPost }).post, form.social_caption)
      )
      await load()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro de rede ao guardar.'
      )
    }
    setSaving(false)
  }

  async function onDelete(id: string) {
    if (!confirm('Apagar este artigo? Esta ação não se desfaz.')) return
    setError(null)
    const res = await fetch(`/api/se/blog/${id}`, { method: 'DELETE' })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'Erro ao apagar')
      return
    }
    if (editingId === id) startCreate()
    await load()
  }

  /** Só preenche o formulário — sem gravar nem Meta. */
  async function runAiDraft() {
    if (!aiTopic.trim()) {
      setError('Indica um topic para a IA.')
      return
    }
    setAiBusy(true)
    setError(null)
    setOkMsg(null)
    try {
      const res = await fetch('/api/se/content/generate-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: aiTopic.trim(),
          target_destination: aiDestination,
        }),
      })
      const data = await res.json()
      if (!res.ok || data.success === false) {
        setError(data.error || 'Falha na geração do rascunho')
        setAiBusy(false)
        return
      }

      setEditingId(null)
      setOriginalSite(null)
      setForm({
        title: data.title || '',
        slug: data.slug || slugify(data.title || ''),
        excerpt: data.excerpt || '',
        content: data.content || '',
        cover_image: data.cover_image || '',
        category: (BLOG_CATEGORIES.includes(data.category)
          ? data.category
          : 'Destinations') as BlogCategory,
        site: 'se',
        meta_title: data.meta_title || '',
        meta_description: data.meta_description || '',
        author_name: 'SportsEvents Editorial',
        published: false,
        social_caption: data.social_caption || '',
      })
      setPubIg(false)
      setPubFb(false)
      setOkMsg(
        'Rascunho IA no formulário. Revê texto + capa; depois guarda / publica no site. Redes são opcionais.'
      )
    } catch {
      setError('Erro de rede na geração do rascunho.')
    }
    setAiBusy(false)
  }

  async function regenerateCaptionForBrand() {
    const topic =
      aiTopic.trim() ||
      form.title.trim() ||
      form.excerpt.trim() ||
      form.social_caption.trim()
    if (!topic) {
      setError('Precisas de topic ou título para regenerar a caption.')
      return
    }
    setCaptionBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/ai/generate-social', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic,
          brand: socialBrand,
          hub: socialBrand === 'SportsEvents' ? aiDestination : 'General',
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Falha ao gerar caption da marca')
        setCaptionBusy(false)
        return
      }
      const caption = [data.slogan, data.extra].filter(Boolean).join('\n\n')
      setForm((f) => ({ ...f, social_caption: caption }))
      setOkMsg(`Caption regenerada para ${socialBrand}.`)
    } catch {
      setError('Erro de rede ao gerar caption.')
    }
    setCaptionBusy(false)
  }

  function sendCaptionToSocialTab() {
    const slogan =
      form.social_caption.trim() ||
      form.excerpt.trim() ||
      form.title.trim()
    if (!slogan) {
      setError('Não há caption/texto para enviar às Redes.')
      return
    }
    try {
      sessionStorage.setItem(
        SOCIAL_DRAFT_KEY,
        JSON.stringify({
          brand: socialBrand,
          hub: socialBrand === 'SportsEvents' ? aiDestination : 'General',
          slogan: form.social_caption.trim() || slogan,
          extra: '',
          image_url: form.cover_image || '',
          from: 'blogs',
          site: form.site,
          at: Date.now(),
        })
      )
      setOkMsg('Texto preparado. Abre Redes & Meta para continuar.')
    } catch {
      setError('Não foi possível guardar o draft para Redes.')
    }
  }

  async function publishSelectedSocial() {
    if (!form.slug.trim()) {
      setError('Guarda o artigo com slug antes de publicar nas redes.')
      return
    }
    if (!pubIg && !pubFb) {
      setError('Marca Instagram e/ou Facebook (opcional — só se quiseres redes).')
      return
    }
    const platforms: Array<'instagram' | 'facebook'> = []
    if (pubIg) platforms.push('instagram')
    if (pubFb) platforms.push('facebook')

    if (
      metaReady &&
      ((pubFb && !metaReady.ready_for_facebook) ||
        (pubIg && !metaReady.ready_for_instagram))
    ) {
      setError(
        'Meta incompleto: preenche META_PAGE_ACCESS_TOKEN, META_PAGE_ID e INSTAGRAM_BUSINESS_ACCOUNT_ID no .env.local / Netlify.'
      )
      return
    }

    setSocialBusy(true)
    setError(null)
    setOkMsg(null)
    try {
      const res = await fetch('/api/se/content/publish-social', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: form.slug.trim(),
          site: form.site,
          platforms,
          caption: form.social_caption || undefined,
          destination: aiDestination,
          brand: socialBrand,
          hub: socialBrand === 'SportsEvents' ? aiDestination : 'General',
        }),
      })
      const data = await res.json()
      const bits = [
        data.instagram_published ? 'Instagram OK' : null,
        data.facebook_published ? 'Facebook OK' : null,
        data.cover_source && data.cover_source !== 'article'
          ? `capa=${data.cover_source}`
          : null,
      ].filter(Boolean)
      if (bits.length) setOkMsg(bits.join(' · '))
      const errs = [
        data.error,
        data.errors?.config,
        data.errors?.instagram,
        data.errors?.facebook,
      ].filter(Boolean)
      if (errs.length) setError(errs.join(' | '))
      if (!bits.length && !errs.length) {
        setError('Nada foi publicado nas redes.')
      }
      if (data.image_url && !form.cover_image) {
        setForm((f) => ({ ...f, cover_image: data.image_url }))
      }
    } catch {
      setError('Erro de rede ao publicar nas redes.')
    }
    setSocialBusy(false)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-black text-white flex items-center gap-2">
            <Newspaper className="w-4 h-4 text-cyan-400" />
            Blogs
          </h2>
          <p className="mt-1 text-[11px] text-slate-500 max-w-xl">
            Cada artigo vive num só blog: sportsevents.app ou padel1.app.
            Produtos/loja → tipicamente padel1. Para mudar de blog, altera
            «Publicar em» e guarda (move o artigo). IA → rever → publicar.
            Instagram/Facebook opcionais.
          </p>
        </div>
        <button
          type="button"
          onClick={startCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs px-4 py-2.5"
        >
          <Plus className="w-3.5 h-3.5" /> Novo artigo
        </button>
      </div>

      {error && (
        <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
          {error}
        </p>
      )}
      {okMsg && (
        <p className="text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-2 inline-flex items-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5" /> {okMsg}
        </p>
      )}

      <div className="rounded-2xl border border-cyan-500/20 bg-cyan-500/5 p-4 space-y-3">
        <div>
          <h3 className="text-xs font-black uppercase tracking-wider text-cyan-300">
            Gerar rascunho IA
          </h3>
          <p className="text-[11px] text-slate-500 mt-1">
            Preenche o formulário à direita (título, slug, excerpt, SEO, conteúdo,
            sugestão de caption e capa do hub). Não publica sozinho.
          </p>
          {metaReady && (
            <p
              className={`mt-2 text-[11px] ${
                metaReady.ready_for_facebook || metaReady.ready_for_instagram
                  ? 'text-emerald-400'
                  : 'text-amber-400'
              }`}
            >
              Meta env:{' '}
              {metaReady.meta_page_token ? 'token✓' : 'token✗'} ·{' '}
              {metaReady.meta_page_id ? 'page✓' : 'page✗'} ·{' '}
              {metaReady.instagram_business_id ? 'IG✓' : 'IG✗'}
              {' — '}redes só quando tu pedires.
            </p>
          )}
        </div>
        <div className="grid sm:grid-cols-[1fr_160px_auto] gap-2 items-end">
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
              Topic
            </span>
            <input
              className={inputCls}
              value={aiTopic}
              onChange={(e) => setAiTopic(e.target.value)}
              placeholder="e.g. Best time for padel camps in Marbella"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
              Hub (capa)
            </span>
            <select
              className={inputCls}
              value={aiDestination}
              onChange={(e) =>
                setAiDestination(
                  e.target.value as 'Marbella' | 'Algarve' | 'Barcelona'
                )
              }
            >
              <option value="Algarve">Algarve</option>
              <option value="Marbella">Marbella</option>
              <option value="Barcelona">Barcelona</option>
            </select>
          </label>
          <button
            type="button"
            disabled={aiBusy}
            onClick={() => void runAiDraft()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-bold text-xs px-4 py-2.5"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {aiBusy ? 'A gerar…' : 'Gerar Rascunho IA'}
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-[280px_minmax(0,1fr)] gap-6">
        <aside className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3 max-h-[70vh] overflow-y-auto space-y-1">
          <div className="px-1 pb-2">
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Filtrar site
              </span>
              <select
                className={inputCls}
                value={listFilter}
                onChange={(e) =>
                  setListFilter(e.target.value as 'all' | BlogSite)
                }
              >
                <option value="all">Todos</option>
                {BLOG_SITES.map((s) => (
                  <option key={s} value={s}>
                    {BLOG_SITE_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {loading && (
            <p className="text-[11px] text-slate-500 px-2 py-3">A carregar…</p>
          )}
          {!loading &&
            posts.filter((p) => listFilter === 'all' || p.site === listFilter)
              .length === 0 && (
              <p className="text-[11px] text-slate-500 px-2 py-3">
                Ainda sem artigos. Cria o primeiro.
              </p>
            )}
          {posts
            .filter((p) => listFilter === 'all' || p.site === listFilter)
            .map((p) => (
            <div
              key={p.id}
              className={`rounded-xl border px-3 py-2.5 ${
                editingId === p.id
                  ? 'border-cyan-500/40 bg-cyan-500/10'
                  : 'border-transparent hover:bg-slate-800/50'
              }`}
            >
              <button
                type="button"
                onClick={() => startEdit(p)}
                className="w-full text-left"
              >
                <div className="text-xs font-semibold text-white line-clamp-2">
                  {p.title}
                </div>
                <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-slate-500">
                  <span
                    className={
                      p.site === 'padel1' ? 'text-rose-300' : 'text-cyan-300'
                    }
                  >
                    {BLOG_SITE_LABELS[normalizeSite(p.site)]}
                  </span>
                  <span>{p.category}</span>
                  <span
                    className={
                      p.published_at ? 'text-emerald-400' : 'text-amber-400'
                    }
                  >
                    {p.published_at ? 'Publicado' : 'Rascunho'}
                  </span>
                </div>
              </button>
              <div className="mt-2 flex gap-2">
                {p.published_at && (
                  <a
                    href={blogPublicUrl(normalizeSite(p.site), p.slug)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[10px] text-cyan-400 hover:underline"
                  >
                    Ver <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onDelete(p.id)}
                  className="inline-flex items-center gap-1 text-[10px] text-rose-400 hover:underline"
                >
                  <Trash2 className="w-3 h-3" /> Apagar
                </button>
              </div>
            </div>
          ))}
        </aside>

        <form
          onSubmit={onSubmit}
          className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4"
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Título *
              </span>
              <input
                className={inputCls}
                value={form.title}
                onChange={(e) => {
                  const title = e.target.value
                  setForm((f) => ({
                    ...f,
                    title,
                    slug:
                      !editingId && (!f.slug || f.slug === slugify(f.title))
                        ? slugify(title)
                        : f.slug,
                  }))
                }}
                required
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Slug (URL)
              </span>
              <input
                className={inputCls}
                value={form.slug}
                onChange={(e) =>
                  setForm((f) => ({ ...f, slug: slugify(e.target.value) }))
                }
                placeholder="padel-camps-in-spain"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Publicar em *
              </span>
              <select
                className={inputCls}
                value={form.site}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    site: e.target.value as BlogSite,
                  }))
                }
              >
                {BLOG_SITES.map((s) => (
                  <option key={s} value={s}>
                    {BLOG_SITE_LABELS[s]}
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-slate-500">
                Produtos/loja → tipicamente padel1.app. Um artigo = um blog.
                {editingId && originalSite && form.site !== originalSite ? (
                  <span className="block mt-1 text-amber-300">
                    Ao guardar, o artigo sai de {BLOG_SITE_LABELS[originalSite]}{' '}
                    e passa só para {BLOG_SITE_LABELS[form.site]}.
                  </span>
                ) : null}
              </p>
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Categoria
              </span>
              <select
                className={inputCls}
                value={form.category}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    category: e.target.value as BlogCategory,
                  }))
                }
              >
                {BLOG_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Autor
              </span>
              <input
                className={inputCls}
                value={form.author_name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, author_name: e.target.value }))
                }
              />
            </label>
            <div className="sm:col-span-2">
              <ImageUploadField
                label="Imagem de capa"
                value={form.cover_image}
                onChange={(url) => {
                  setForm((f) => ({ ...f, cover_image: url }))
                  if (url) setOkMsg('Imagem de capa carregada.')
                }}
                kind="blog"
                slug={form.slug || 'draft'}
                allowUrlFallback
              />
              <p className="mt-1 text-[10px] text-slate-500">
                Sem capa no Meta: gera AI ou usa default do hub (
                {aiDestination}).
              </p>
            </div>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Excerpt (card / listagem)
              </span>
              <textarea
                className={`${inputCls} min-h-[64px]`}
                value={form.excerpt}
                onChange={(e) =>
                  setForm((f) => ({ ...f, excerpt: e.target.value }))
                }
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Meta title (SEO)
              </span>
              <input
                className={inputCls}
                value={form.meta_title}
                onChange={(e) =>
                  setForm((f) => ({ ...f, meta_title: e.target.value }))
                }
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Meta description (SEO)
              </span>
              <input
                className={inputCls}
                value={form.meta_description}
                onChange={(e) =>
                  setForm((f) => ({ ...f, meta_description: e.target.value }))
                }
              />
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Conteúdo do artigo
              </span>
              <p className="text-[10px] text-slate-500 leading-relaxed">
                Podes colar texto normal (parágrafos separados por linha em
                branco). Títulos como &quot;1. Spring Stage…&quot; ou linhas com{' '}
                <code className="text-cyan-400">##</code> viram headings. Também
                podes usar HTML (&lt;p&gt;, &lt;h2&gt;, &lt;ul&gt;). Ao guardar,
                o layout é formatado automaticamente.
              </p>
              <textarea
                className={`${inputCls} min-h-[280px] font-mono text-[11px] leading-relaxed`}
                value={form.content}
                onChange={(e) =>
                  setForm((f) => ({ ...f, content: e.target.value }))
                }
                placeholder={
                  'Intro paragraph…\n\n1. First section title\nDetails here…\n\n## Another heading\nMore text…'
                }
              />
            </label>
            {form.content.trim() && (
              <div className="sm:col-span-2 rounded-xl border border-slate-800 bg-slate-950/80 p-4">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold block mb-3">
                  Pré-visualização do layout
                </span>
                <BlogContentPreview content={form.content} />
              </div>
            )}
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Sugestão caption redes (não grava no post)
              </span>
              <textarea
                className={`${inputCls} min-h-[120px]`}
                value={form.social_caption}
                onChange={(e) =>
                  setForm((f) => ({ ...f, social_caption: e.target.value }))
                }
                placeholder="Caption Instagram/Facebook sugerida pela IA…"
              />
            </label>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={form.published}
              onChange={(e) =>
                setForm((f) => ({ ...f, published: e.target.checked }))
              }
              className="rounded border-slate-600"
            />
            Publicado em {BLOG_SITE_LABELS[form.site]}/blog
          </label>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Megaphone className="w-3.5 h-3.5 text-cyan-400" />
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Redes (opcional)
              </span>
            </div>
            <div className="grid sm:grid-cols-[160px_1fr] gap-2">
              <label className="block space-y-1">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                  Marca
                </span>
                <select
                  className={inputCls}
                  value={socialBrand}
                  onChange={(e) =>
                    setSocialBrand(e.target.value as HubBrand)
                  }
                >
                  {HUB_BRANDS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex flex-wrap items-end gap-2">
                <button
                  type="button"
                  disabled={captionBusy}
                  onClick={() => void regenerateCaptionForBrand()}
                  className="rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-slate-200 font-bold text-xs px-3 py-2.5"
                >
                  {captionBusy ? 'A gerar…' : 'Regenerar caption (marca)'}
                </button>
                <button
                  type="button"
                  onClick={sendCaptionToSocialTab}
                  className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 font-bold text-xs px-3 py-2.5"
                >
                  Preparar → Redes & Meta
                </button>
                <Link
                  href="/conteudo/social"
                  className="inline-flex items-center rounded-xl border border-slate-700 px-3 py-2.5 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Abrir Redes & Meta
                </Link>
              </div>
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-slate-300">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={pubIg}
                  onChange={(e) => setPubIg(e.target.checked)}
                  className="rounded border-slate-600 accent-cyan-400"
                />
                Instagram
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={pubFb}
                  onChange={(e) => setPubFb(e.target.checked)}
                  className="rounded border-slate-600 accent-cyan-400"
                />
                Facebook
              </label>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-bold text-xs px-4 py-2.5"
            >
              <Save className="w-3.5 h-3.5" />
              {saving
                ? 'A guardar…'
                : editingId && originalSite && form.site !== originalSite
                  ? `Mover para ${BLOG_SITE_LABELS[form.site]}`
                  : editingId
                    ? 'Guardar alterações'
                    : 'Criar artigo'}
            </button>
            {editingId && form.slug && (
              <button
                type="button"
                disabled={socialBusy || (!pubIg && !pubFb)}
                title={
                  !pubIg && !pubFb
                    ? 'Marca Instagram e/ou Facebook'
                    : undefined
                }
                onClick={() => void publishSelectedSocial()}
                className="inline-flex items-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 disabled:opacity-50 text-cyan-300 font-bold text-xs px-4 py-2.5"
              >
                {socialBusy ? 'A publicar redes…' : 'Publicar nas redes marcadas'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}
