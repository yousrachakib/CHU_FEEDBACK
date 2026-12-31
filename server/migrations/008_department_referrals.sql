CREATE TABLE departments (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  emails      text[] NOT NULL CHECK (cardinality(emails) BETWEEN 1 AND 10),
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX departments_name_key ON departments (lower(name));

CREATE TABLE referrals (
  id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  review_id           bigint REFERENCES reviews (id),
  patient_message_id  integer REFERENCES patient_messages (id) ON DELETE CASCADE,
  department_id       bigint NOT NULL REFERENCES departments (id),

  note                text CHECK (char_length(note) <= 2000),
  token_hash          text NOT NULL UNIQUE,
  expires_at          timestamptz NOT NULL,
  sent_by             bigint NOT NULL REFERENCES users (id),
  sent_at             timestamptz NOT NULL DEFAULT now(),
  first_viewed_at     timestamptz,
  status              text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'answered', 'cancelled')),
  answer              text CHECK (char_length(answer) <= 5000),
  answer_recorded_by  bigint REFERENCES users (id),
  answer_recorded_at  timestamptz,
  CONSTRAINT one_subject CHECK ((review_id IS NULL) <> (patient_message_id IS NULL)),
  CONSTRAINT answered_has_answer CHECK (status <> 'answered' OR (answer IS NOT NULL AND answer_recorded_at IS NOT NULL))
);
CREATE INDEX referrals_review_idx ON referrals (review_id);
CREATE INDEX referrals_message_idx ON referrals (patient_message_id);
