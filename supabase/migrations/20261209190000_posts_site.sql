-- HUB-162: Blog multi-site — site se | padel1
-- Projecto SE: tprbpeacicadsbmvxcqk
-- Idempotente. Alinhado com Player HUB-161.

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS site text NOT NULL DEFAULT 'se';

ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_site_check;
ALTER TABLE public.posts
  ADD CONSTRAINT posts_site_check
  CHECK (site IN ('se', 'padel1'));

-- Trocar UNIQUE(slug) → UNIQUE(site, slug)
ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_slug_key;

DO $$
DECLARE
  cname text;
BEGIN
  FOR cname IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'posts'
      AND con.contype = 'u'
      AND pg_get_constraintdef(con.oid) ILIKE '%(slug)%'
      AND pg_get_constraintdef(con.oid) NOT ILIKE '%site%'
  LOOP
    EXECUTE format('ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS %I', cname);
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS posts_site_slug_uidx
  ON public.posts (site, slug);

CREATE INDEX IF NOT EXISTS posts_site_idx
  ON public.posts (site);
