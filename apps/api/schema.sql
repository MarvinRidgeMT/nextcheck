-- The server can't read anything in here: iv and body are scrambled on the phone.
CREATE TABLE IF NOT EXISTS circles (
  id uuid PRIMARY KEY,
  head bigint NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS devices (
  id uuid PRIMARY KEY,
  circle_id uuid NOT NULL REFERENCES circles,
  token_hash bytea NOT NULL UNIQUE,
  revoked_at timestamptz
);

CREATE TABLE IF NOT EXISTS invites (
  token_hash bytea PRIMARY KEY,
  circle_id uuid NOT NULL REFERENCES circles,
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);

CREATE TABLE IF NOT EXISTS events (
  circle_id uuid NOT NULL REFERENCES circles,
  seq bigint NOT NULL,
  id uuid NOT NULL,
  device_id uuid NOT NULL REFERENCES devices,
  clock text NOT NULL,
  iv bytea NOT NULL,
  body bytea NOT NULL,
  PRIMARY KEY (circle_id, seq),
  UNIQUE (circle_id, id)
);
