CREATE TABLE users (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email       text NOT NULL,
  name        text NOT NULL,
  role        text NOT NULL CHECK (role IN ('reader', 'writer', 'validator', 'admin')),
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX users_email_key ON users (lower(email));

CREATE TABLE reviews (
  id                      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  google_review_id        text NOT NULL UNIQUE,
  status                  text NOT NULL DEFAULT 'new'
                            CHECK (status IN ('new', 'assigned', 'pending_validation', 'replied', 'closed')),
  assigned_to             bigint REFERENCES users (id),
  first_seen_at           timestamptz NOT NULL DEFAULT now(),

  removed_from_google_at  timestamptz,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assigned_needs_assignee CHECK (status <> 'assigned' OR assigned_to IS NOT NULL)
);
CREATE INDEX reviews_status_idx ON reviews (status);
CREATE INDEX reviews_assigned_to_idx ON reviews (assigned_to);

CREATE TABLE review_content (
  review_id          bigint PRIMARY KEY REFERENCES reviews (id) ON DELETE CASCADE,
  reviewer_name      text,
  rating             smallint CHECK (rating BETWEEN 1 AND 5),
  comment            text,
  review_date        timestamptz NOT NULL,
  review_updated_at  timestamptz,

  google_reply_body        text,
  google_reply_updated_at  timestamptz,
  fetched_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX review_content_fetched_at_idx ON review_content (fetched_at);

CREATE TABLE replies (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  review_id     bigint NOT NULL REFERENCES reviews (id),
  body          text NOT NULL CHECK (length(trim(body)) > 0),
  written_by    bigint NOT NULL REFERENCES users (id),
  validated_by  bigint REFERENCES users (id),
  validated_at  timestamptz,
  published_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT validation_is_complete
    CHECK ((validated_by IS NULL) = (validated_at IS NULL)),
  CONSTRAINT published_needs_validation
    CHECK (published_at IS NULL OR validated_at IS NOT NULL)
);
CREATE INDEX replies_review_id_idx ON replies (review_id);

CREATE TABLE notes (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  review_id   bigint NOT NULL REFERENCES reviews (id),
  author_id   bigint NOT NULL REFERENCES users (id),
  body        text NOT NULL CHECK (length(trim(body)) > 0),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notes_review_id_idx ON notes (review_id);

CREATE TABLE reply_templates (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title       text NOT NULL,
  body        text NOT NULL,
  active      boolean NOT NULL DEFAULT true,
  created_by  bigint REFERENCES users (id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE activity_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint REFERENCES users (id),
  review_id   bigint REFERENCES reviews (id),
  action      text NOT NULL,
  details     jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_log_review_id_idx ON activity_log (review_id, created_at);
CREATE INDEX activity_log_created_at_idx ON activity_log (created_at);

CREATE FUNCTION activity_log_block_changes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'activity_log is append-only';
END;
$$;
CREATE TRIGGER activity_log_no_update_delete
  BEFORE UPDATE OR DELETE ON activity_log
  FOR EACH ROW EXECUTE FUNCTION activity_log_block_changes();
