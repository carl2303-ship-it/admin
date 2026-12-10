import type { SupabaseClient } from '@supabase/supabase-js'
import { replaceInlineDataImages } from '@/lib/sportsevents/blog-inline-images'

const BUCKET_PRIMARY = 'media-assets'
const BUCKET_FALLBACK = 'blog-assets'

function safeFolder(raw: string): string {
  const s = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9/_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
  return s || 'draft'
}

async function uploadBytes(
  client: SupabaseClient,
  args: {
    bytes: Uint8Array
    mime: string
    ext: string
    index: number
    slug: string
  }
): Promise<string> {
  const path = `blog/${safeFolder(args.slug)}/${Date.now()}-inline-${args.index}.${args.ext}`
  let bucket = BUCKET_PRIMARY
  let { error } = await client.storage.from(bucket).upload(path, args.bytes, {
    contentType: args.mime,
    upsert: true,
    cacheControl: '31536000',
  })

  if (error && /bucket|not found|does not exist/i.test(error.message)) {
    bucket = BUCKET_FALLBACK
    ;({ error } = await client.storage.from(bucket).upload(path, args.bytes, {
      contentType: args.mime,
      upsert: true,
      cacheControl: '31536000',
    }))
  }

  if (error) {
    throw new Error(error.message)
  }

  return client.storage.from(bucket).getPublicUrl(path).data.publicUrl
}

/** Defesa no servidor: se o body passou o gateway mas ainda tem data-URIs. */
export async function materializeInlineImagesInPost(
  client: SupabaseClient,
  fields: {
    content: string
    cover_image: string | null
    slug: string
  }
): Promise<{
  content: string
  cover_image: string | null
  replaced: number
}> {
  let replaced = 0
  let content = fields.content
  let cover = fields.cover_image

  const contentResult = await replaceInlineDataImages(content, async (img) => {
    const url = await uploadBytes(client, {
      ...img,
      slug: fields.slug,
    })
    return url
  })
  content = contentResult.html
  replaced += contentResult.replaced

  if (cover && cover.startsWith('data:image/')) {
    const coverResult = await replaceInlineDataImages(cover, async (img) => {
      const url = await uploadBytes(client, {
        ...img,
        slug: fields.slug,
      })
      return url
    })
    cover = coverResult.html
    replaced += coverResult.replaced
  }

  return { content, cover_image: cover, replaced }
}
