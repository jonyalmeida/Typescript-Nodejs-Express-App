CREATE TABLE IF NOT EXISTS places (
  id         text PRIMARY KEY,
  name       text NOT NULL,
  lat        double precision NOT NULL,
  lng        double precision NOT NULL,
  times_seen bigint NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS places_popular ON places (times_seen DESC, id);

-- RabbitMQ can deliver a message twice. Remembering each event ID stops a repeat from being counted again.
CREATE TABLE IF NOT EXISTS seen_events (
  id      uuid PRIMARY KEY,
  seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS seen_events_age ON seen_events (seen_at);
