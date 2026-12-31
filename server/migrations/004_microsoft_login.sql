ALTER TABLE users ADD COLUMN microsoft_oid uuid UNIQUE;

CREATE TABLE oidc_logins (
  state_hash     text PRIMARY KEY,
  browser_hash   text NOT NULL,
  nonce          text NOT NULL,
  code_verifier  text NOT NULL,
  expires_at     timestamptz NOT NULL,
  used_at        timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);
