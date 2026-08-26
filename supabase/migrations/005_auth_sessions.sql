-- DelayVector auth hardening: server-side session invalidation (Sign Out replay protection).
-- The jdtunes_session cookie now holds an opaque random token; only its SHA-256
-- digest is stored here (never the raw token). Sign Out revokes the row, so a
-- copied pre-logout cookie can never authenticate again. Old stateless HMAC
-- cookies do not match the new token shape and simply require a fresh login.
CREATE TABLE IF NOT EXISTS auth_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  token_digest TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS auth_sessions_user_idx ON auth_sessions(user_id);
