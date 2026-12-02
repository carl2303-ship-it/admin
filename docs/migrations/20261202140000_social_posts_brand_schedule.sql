-- HUB-119: brand + status + scheduled_at em social_posts
-- Projecto Supabase SportsEvents: tprbpeacicadsbmvxcqk
-- Idempotente — seguro re-correr no SQL Editor.

ALTER TABLE public.social_posts
  ADD COLUMN IF NOT EXISTS brand text NOT NULL DEFAULT 'SportsEvents';

ALTER TABLE public.social_posts
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'published';

ALTER TABLE public.social_posts
  ADD COLUMN IF NOT EXISTS scheduled_at timestamptz;

-- Constraints (drop + create para re-run)
ALTER TABLE public.social_posts
  DROP CONSTRAINT IF EXISTS social_posts_brand_check;
ALTER TABLE public.social_posts
  ADD CONSTRAINT social_posts_brand_check
  CHECK (brand IN ('BoostPadel', 'Padel One', 'SportsEvents'));

ALTER TABLE public.social_posts
  DROP CONSTRAINT IF EXISTS social_posts_status_check;
ALTER TABLE public.social_posts
  ADD CONSTRAINT social_posts_status_check
  CHECK (status IN ('draft', 'scheduled', 'published'));

-- Backfill: posts já com Meta OK
UPDATE public.social_posts
SET status = 'published'
WHERE (instagram_published = true OR facebook_published = true)
  AND status IS DISTINCT FROM 'published';

CREATE INDEX IF NOT EXISTS social_posts_status_scheduled_idx
  ON public.social_posts (status, scheduled_at)
  WHERE status = 'scheduled';

CREATE INDEX IF NOT EXISTS social_posts_brand_created_idx
  ON public.social_posts (brand, created_at DESC);
