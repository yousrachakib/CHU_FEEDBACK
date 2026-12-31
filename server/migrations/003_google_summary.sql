CREATE TABLE google_summary (
  id                  smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  average_rating      numeric(3, 2),
  total_review_count  integer,
  fetched_at          timestamptz NOT NULL DEFAULT now()
);
