-- WedSnap High-Concurrency PostgreSQL Schema
-- Designed for thousands of concurrent wedding guests browsing and uploading photos.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(64) NOT NULL UNIQUE,
  title VARCHAR(120) NOT NULL,
  couple_names VARCHAR(120) NOT NULL,
  event_date DATE NOT NULL,
  location VARCHAR(160) NOT NULL DEFAULT '',
  welcome_message TEXT NOT NULL DEFAULT '',
  photo_count INTEGER NOT NULL DEFAULT 0,
  theme_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS photos (
  id UUID PRIMARY KEY,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  media_kind VARCHAR(16) NOT NULL DEFAULT 'polaroid',
  object_key TEXT NOT NULL UNIQUE,
  url TEXT NOT NULL,
  poster_key TEXT,
  poster_url TEXT,
  duration_ms INTEGER,
  guest_name VARCHAR(80) NOT NULL DEFAULT 'Wedding Guest',
  caption VARCHAR(280) NOT NULL DEFAULT '',
  width INTEGER,
  height INTEGER,
  likes INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent migration for existing databases
ALTER TABLE events
  ADD COLUMN IF NOT EXISTS theme_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS host_user_id TEXT,
  ADD COLUMN IF NOT EXISTS payment_status VARCHAR(16) NOT NULL DEFAULT 'paid',
  ADD COLUMN IF NOT EXISTS uploads_locked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS chip_purchase_id TEXT,
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;

ALTER TABLE photos
  ADD COLUMN IF NOT EXISTS media_kind VARCHAR(16) NOT NULL DEFAULT 'polaroid',
  ADD COLUMN IF NOT EXISTS duration_ms INTEGER,
  ADD COLUMN IF NOT EXISTS poster_key TEXT,
  ADD COLUMN IF NOT EXISTS poster_url TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_events_theme_config_object'
  ) THEN
    ALTER TABLE events
      ADD CONSTRAINT chk_events_theme_config_object
      CHECK (jsonb_typeof(theme_config) = 'object');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_events_payment_status'
  ) THEN
    ALTER TABLE events
      ADD CONSTRAINT chk_events_payment_status
      CHECK (payment_status IN ('draft', 'paid'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_photos_media_kind'
  ) THEN
    ALTER TABLE photos
      ADD CONSTRAINT chk_photos_media_kind
      CHECK (media_kind IN ('polaroid', 'photobooth', 'video'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_photos_duration_ms'
  ) THEN
    ALTER TABLE photos
      ADD CONSTRAINT chk_photos_duration_ms
      CHECK (duration_ms IS NULL OR (duration_ms > 0 AND duration_ms <= 30000));
  END IF;
END $$;

-- Composite index for ultra-fast unfiltered keyset (cursor) pagination
CREATE INDEX IF NOT EXISTS idx_photos_event_created_id
  ON photos (event_id, created_at DESC, id DESC);

-- Composite index for O(1) filtered keyset pagination by media_kind
CREATE INDEX IF NOT EXISTS idx_photos_event_kind_created_id
  ON photos (event_id, media_kind, created_at DESC, id DESC);

-- Fast host dashboard lookup
CREATE INDEX IF NOT EXISTS idx_events_host_user_id
  ON events (host_user_id, created_at DESC)
  WHERE host_user_id IS NOT NULL;

-- Idempotency guard for CHIP webhook replays
CREATE UNIQUE INDEX IF NOT EXISTS idx_events_chip_purchase_id
  ON events (chip_purchase_id)
  WHERE chip_purchase_id IS NOT NULL;

-- Lightweight host profile directory for platform admin views (cross-driver)
CREATE TABLE IF NOT EXISTS host_profiles (
  id TEXT PRIMARY KEY,
  email VARCHAR(160) NOT NULL,
  name VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_host_profiles_created_at
  ON host_profiles (created_at DESC);
