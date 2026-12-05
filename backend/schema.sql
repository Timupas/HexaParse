CREATE TABLE IF NOT EXISTS users (
    id BIGINT PRIMARY KEY,
    username VARCHAR(64),
    first_name VARCHAR(128),
    plan VARCHAR(16) NOT NULL DEFAULT 'free',
    scans_used INTEGER NOT NULL DEFAULT 0,
    scan_day DATE NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subscriptions (
    id SERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan VARCHAR(16) NOT NULL CHECK (plan IN ('lite', 'pro')),
    starts_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    telegram_payment_charge_id VARCHAR(128) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_subscriptions_user_id ON subscriptions(user_id);
CREATE INDEX IF NOT EXISTS ix_subscriptions_expires_at ON subscriptions(expires_at);

CREATE TABLE IF NOT EXISTS nft_lots (
    id VARCHAR(128) PRIMARY KEY,
    gift_name VARCHAR(128) NOT NULL,
    gift_number INTEGER NOT NULL,
    backdrop VARCHAR(64) NOT NULL,
    price_stars INTEGER NOT NULL CHECK (price_stars > 0),
    floor_stars INTEGER NOT NULL CHECK (floor_stars > price_stars),
    market_name VARCHAR(64) NOT NULL,
    buy_url VARCHAR(512) NOT NULL,
    image_url VARCHAR(1024),
    backdrop_image_url VARCHAR(1024),
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_nft_lots_gift_name ON nft_lots(gift_name);
CREATE INDEX IF NOT EXISTS ix_nft_lots_backdrop ON nft_lots(backdrop);
CREATE INDEX IF NOT EXISTS ix_nft_lots_updated_at ON nft_lots(updated_at);

CREATE TABLE IF NOT EXISTS scan_logs (
    id SERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    backdrop VARCHAR(64),
    collection VARCHAR(128),
    scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    results_count INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_scan_logs_user_id ON scan_logs(user_id);
CREATE INDEX IF NOT EXISTS ix_scan_logs_scanned_at ON scan_logs(scanned_at);

CREATE TABLE IF NOT EXISTS user_settings (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    language VARCHAR(2) NOT NULL DEFAULT 'en' CHECK (language IN ('ru', 'en')),
    theme_preset VARCHAR(16) NOT NULL DEFAULT 'MONOCHROME',
    solid_color VARCHAR(7) NOT NULL DEFAULT '#030303',
    custom_theme JSON,
    compact_mode BOOLEAN NOT NULL DEFAULT FALSE,
    haptics BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
