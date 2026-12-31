CREATE TABLE patient_messages (
  id              serial PRIMARY KEY,
  body            text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  contact_name    text CHECK (char_length(contact_name) <= 120),
  contact_phone   text CHECK (char_length(contact_phone) <= 40),
  contact_email   text CHECK (char_length(contact_email) <= 200),

  consent_at      timestamptz NOT NULL,

  is_test         boolean NOT NULL,
  status          text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'handled')),
  handled_by      integer REFERENCES users(id),
  handled_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX patient_messages_created ON patient_messages (created_at DESC);
