-- Media engine: shows that make, render and post a video on a schedule.

CREATE TABLE shows (
  id          uuid PRIMARY KEY,
  type        text NOT NULL DEFAULT 'chess',
  name        text NOT NULL,
  enabled     boolean NOT NULL DEFAULT false,
  enabled_at  timestamptz,
  rehearsal   boolean NOT NULL DEFAULT true,   -- uploads stay private, nothing is published
  approval    boolean NOT NULL DEFAULT false,  -- every video waits for the owner
  timezone    text NOT NULL,
  start_time  text NOT NULL DEFAULT '08:00',
  post_time   text NOT NULL DEFAULT '12:00',
  days        int[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}', -- 0 = Sunday
  settings    jsonb NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE songs (
  id           uuid PRIMARY KEY,
  query        text NOT NULL,                  -- what the owner typed: a link, or artist and title
  title        text,
  artist       text,
  status       text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'ready', 'rejected')),
  reason       text,
  info         jsonb,
  source       text NOT NULL DEFAULT 'owner' CHECK (source IN ('owner', 'auto')),
  last_used_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX songs_query ON songs (lower(query));

CREATE TABLE runs (
  id          uuid PRIMARY KEY,
  show_id     uuid NOT NULL REFERENCES shows(id),
  kind        text NOT NULL CHECK (kind IN ('daily', 'manual')),
  local_date  date NOT NULL,                   -- the day in the show's timezone
  post_at     timestamptz,                     -- null: no slot, posts when approved
  state       text NOT NULL DEFAULT 'making' CHECK (state IN
                ('making', 'rendering', 'checking', 'ready', 'posting', 'scheduled', 'posted', 'rehearsed', 'held', 'failed', 'skipped')),
  take        int NOT NULL DEFAULT 1,          -- goes up on every remake; older tasks and posts are ignored
  steps       jsonb NOT NULL DEFAULT '{}',
  content     jsonb NOT NULL DEFAULT '{}',
  song_id     uuid REFERENCES songs(id) ON DELETE SET NULL,
  job_id      uuid REFERENCES jobs(id),
  poster_url  text,
  hold_reason text,
  error       text,
  alerted_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX runs_one_per_day ON runs (show_id, local_date) WHERE kind = 'daily';
CREATE INDEX runs_state ON runs (state);
CREATE INDEX runs_job ON runs (job_id);

-- Everything already used, so the next video differs. Kept when songs or runs go away.
CREATE TABLE show_history (
  id         bigserial PRIMARY KEY,
  show_id    uuid NOT NULL REFERENCES shows(id),
  run_id     uuid,
  take       int,
  song       text,
  artist     text,
  position   text,
  fen        text,
  theme      text,
  title      text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, take)
);

CREATE TABLE makers (
  id           uuid PRIMARY KEY,
  name         text NOT NULL,
  token_hash   text NOT NULL UNIQUE,
  last_seen_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  revoked_at   timestamptz
);

CREATE TABLE maker_tasks (
  id               uuid PRIMARY KEY,
  kind             text NOT NULL CHECK (kind IN ('make', 'check', 'song', 'topup')),
  run_id           uuid REFERENCES runs(id),
  take             int,
  song_id          uuid REFERENCES songs(id) ON DELETE CASCADE,
  status           text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed', 'dropped')),
  attempts         int NOT NULL DEFAULT 0,
  not_before       timestamptz NOT NULL DEFAULT now(),
  maker_id         uuid REFERENCES makers(id),
  lease_expires_at timestamptz,
  upload_id        uuid,
  error            text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  finished_at      timestamptz
);
CREATE INDEX maker_tasks_status ON maker_tasks (status, not_before);
CREATE INDEX maker_tasks_run ON maker_tasks (run_id);

CREATE TABLE channels (
  id           uuid PRIMARY KEY,
  platform     text NOT NULL UNIQUE CHECK (platform IN ('youtube')),
  external_id  text NOT NULL,
  title        text NOT NULL,
  token        text NOT NULL,                  -- encrypted refresh token
  status       text NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'reconnect')),
  error        text,
  connected_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE posts (
  id             uuid PRIMARY KEY,
  run_id         uuid NOT NULL REFERENCES runs(id),
  take           int NOT NULL,
  platform       text NOT NULL,
  channel_ext_id text NOT NULL,
  state          text NOT NULL DEFAULT 'pending' CHECK (state IN
                   ('pending', 'uploading', 'uploaded', 'scheduled', 'published', 'private', 'removing', 'removed', 'failed')),
  rehearsal      boolean NOT NULL DEFAULT false,
  upload_session text,                         -- encrypted resumable upload address, saved before any bytes are sent
  upload_bytes   bigint,
  external_id    text,
  publish_at     timestamptz,
  attempts       int NOT NULL DEFAULT 0,
  next_at        timestamptz NOT NULL DEFAULT now(),
  blocked        text,
  error          text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  published_at   timestamptz,
  UNIQUE (run_id, take, platform)
);
CREATE INDEX posts_state ON posts (state, next_at);

CREATE TABLE oauth_states (
  state_hash text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);
