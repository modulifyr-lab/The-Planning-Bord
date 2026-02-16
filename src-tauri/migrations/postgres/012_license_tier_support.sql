-- Add license_tier column to setup_config for tier-based licensing
ALTER TABLE setup_config ADD COLUMN IF NOT EXISTS license_tier TEXT DEFAULT 'single';
ALTER TABLE setup_config ADD COLUMN IF NOT EXISTS license_activation_id TEXT;
ALTER TABLE setup_config ADD COLUMN IF NOT EXISTS license_expires_at TIMESTAMP;
ALTER TABLE setup_config ADD COLUMN IF NOT EXISTS license_activated_at TIMESTAMP;
