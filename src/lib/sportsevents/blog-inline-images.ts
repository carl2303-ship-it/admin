/**
 * Imagens `data:image/...;base64,...` no HTML do blog incham o body do
 * PUT/POST até ao teto Netlify (~6 MB) → 413. Extrair para Storage e
 * substituir por URL pública.
 */

const DATA_IMAGE_RE =
  /data:image\/(png|jpe?g|gif|webp);base64,([A-Za-z0-9+/=\s]+)/gi

const MIME_EXT: Record<string, string> = {
  png: 'png',
  jpeg: 'jpg',
  jpg: 'jpg',
  gif: 'gif',
  webp: 'webp',
}

export function hasInlineDataImages(input: string | null | undefined): boolean {
  if (!input) return false
  DATA_IMAGE_RE.lastIndex = 0
  return DATA_IMAGE_RE.test(input)
}

export function countInlineDataImages(input: string | null | undefined): number {
  if (!input) return 0
  DATA_IMAGE_RE.lastIndex = 0
  const matches = input.match(DATA_IMAGE_RE)
  return matches?.length ?? 0
}

function normalizeMime(subtype: string): string {
  const s = subtype.toLowerCase()
  if (s === 'jpg') return 'image/jpeg'
  return `image/${s === 'jpeg' ? 'jpeg' : s}`
}

function decodeBase64(b64: string): ArrayBuffer {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64')
    return buf.buffer.slice(
      buf.byteOffset,
      buf.byteOffset + buf.byteLength
    ) as ArrayBuffer
  }
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out.buffer
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer
}

export type InlineUploadFn = (args: {
  bytes: Uint8Array
  mime: string
  ext: string
  index: number
}) => Promise<string>

/**
 * Substitui cada data-URI de imagem pelo URL devolvido por `upload`.
 * Processa em série para não saturar Storage.
 */
export async function replaceInlineDataImages(
  html: string,
  upload: InlineUploadFn
): Promise<{ html: string; replaced: number }> {
  if (!html || !hasInlineDataImages(html)) {
    return { html, replaced: 0 }
  }

  DATA_IMAGE_RE.lastIndex = 0
  const matches = [...html.matchAll(DATA_IMAGE_RE)]
  let out = html
  let replaced = 0

  for (let i = 0; i < matches.length; i++) {
    const full = matches[i][0]
    const subtype = (matches[i][1] || 'png').toLowerCase()
    const b64 = (matches[i][2] || '').replace(/\s+/g, '')
    if (!b64 || !out.includes(full)) continue

    let ab: ArrayBuffer
    try {
      ab = decodeBase64(b64)
    } catch {
      continue
    }
    if (ab.byteLength < 32) continue

    const bytes = new Uint8Array(ab)
    const mime = normalizeMime(subtype)
    const ext = MIME_EXT[subtype] || 'png'
    const url = await upload({ bytes, mime, ext, index: i })
    if (!url) continue

    out = out.replace(full, url)
    replaced += 1
  }

  return { html: out, replaced }
}

/** Upload browser → `/api/se/media/upload` (mesmo caminho da capa). */
export async function uploadInlineImageViaMediaApi(args: {
  bytes: Uint8Array
  mime: string
  ext: string
  index: number
  slug: string
}): Promise<string> {
  const blob = new Blob([toArrayBuffer(args.bytes)], { type: args.mime })
  const file = new File(
    [blob],
    `inline-${Date.now()}-${args.index}.${args.ext}`,
    { type: args.mime }
  )
  const body = new FormData()
  body.append('file', file)
  body.append('kind', 'blog')
  body.append('slug', args.slug || 'draft')
  const res = await fetch('/api/se/media/upload', { method: 'POST', body })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.url) {
    throw new Error(
      (data as { error?: string }).error ||
        `Falha no upload da imagem inline #${args.index + 1}`
    )
  }
  return String(data.url)
}

/** Converte data-URI (cover) num File para o upload multipart do Hub. */
export function dataUrlToFile(
  dataUrl: string,
  fileName = 'inline.png'
): File | null {
  const m = /^data:image\/(png|jpe?g|gif|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    dataUrl.trim()
  )
  if (!m) return null
  const subtype = m[1].toLowerCase()
  const b64 = m[2].replace(/\s+/g, '')
  try {
    const ab = decodeBase64(b64)
    const mime = normalizeMime(subtype)
    const ext = MIME_EXT[subtype] || 'png'
    const name = fileName.includes('.') ? fileName : `${fileName}.${ext}`
    return new File([ab], name, { type: mime })
  } catch {
    return null
  }
}
