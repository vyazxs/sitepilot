const { Pool } = require("pg");

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required.");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : false,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions (expires_at);

    CREATE TABLE IF NOT EXISTS bots (
      id UUID PRIMARY KEY,
      owner TEXT NOT NULL,
      name TEXT NOT NULL,
      application_id TEXT NOT NULL,
      guild_id TEXT,
      token_ciphertext TEXT NOT NULL,
      enabled BOOLEAN NOT NULL DEFAULT FALSE,
      config JSONB NOT NULL DEFAULT '{"commands":[],"modules":{},"automations":[]}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS bots_owner_idx ON bots (owner, updated_at DESC);

    CREATE TABLE IF NOT EXISTS bot_logs (
      id BIGSERIAL PRIMARY KEY,
      bot_id UUID NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
      level TEXT NOT NULL CHECK (level IN ('info', 'warn', 'error')),
      message TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS bot_logs_recent_idx ON bot_logs (bot_id, id DESC);

    CREATE TABLE IF NOT EXISTS bot_counters (
      bot_id UUID NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      points BIGINT NOT NULL DEFAULT 0,
      xp BIGINT NOT NULL DEFAULT 0,
      last_xp_at TIMESTAMPTZ,
      last_daily_at TIMESTAMPTZ,
      PRIMARY KEY (bot_id, guild_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS bot_giveaways (
      id UUID PRIMARY KEY,
      bot_id UUID NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
      guild_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      message_id TEXT NOT NULL,
      prize TEXT NOT NULL,
      ends_at TIMESTAMPTZ NOT NULL,
      completed_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS bot_giveaways_active_idx ON bot_giveaways (ends_at) WHERE completed_at IS NULL;
  `);
  await pool.query("ALTER TABLE bots ADD COLUMN IF NOT EXISTS enabled BOOLEAN NOT NULL DEFAULT FALSE");
  await pool.query("ALTER TABLE bot_counters ADD COLUMN IF NOT EXISTS last_xp_at TIMESTAMPTZ");
  await pool.query("DELETE FROM sessions WHERE expires_at <= NOW()");
}

module.exports = { initializeDatabase, pool };
