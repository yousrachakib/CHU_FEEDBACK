CREATE TABLE login_tokens (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint NOT NULL REFERENCES users (id),
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash  text PRIMARY KEY,
  user_id     bigint NOT NULL REFERENCES users (id),
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_id_idx ON sessions (user_id);

ALTER TABLE users ADD COLUMN notify_new_reviews boolean NOT NULL DEFAULT true;

CREATE TABLE google_credentials (
  id                       smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  refresh_token_encrypted  text NOT NULL,
  connected_by             bigint REFERENCES users (id),
  connected_at             timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE review_content ADD COLUMN google_reply_state text;

ALTER TABLE replies ADD COLUMN submitted_at timestamptz;
ALTER TABLE replies ADD COLUMN unpublished_at timestamptz;
ALTER TABLE replies ADD CONSTRAINT unpublished_needs_published
  CHECK (unpublished_at IS NULL OR published_at IS NOT NULL);

CREATE UNIQUE INDEX replies_one_open_draft ON replies (review_id) WHERE published_at IS NULL;
