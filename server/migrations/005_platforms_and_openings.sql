-- Instagram and TikTok next to YouTube, and a second show: narrated opening lessons.

ALTER TABLE channels DROP CONSTRAINT channels_platform_check;
ALTER TABLE channels ADD CONSTRAINT channels_platform_check CHECK (platform IN ('youtube', 'instagram', 'tiktok'));
ALTER TABLE channels ADD COLUMN token_expires_at timestamptz;

ALTER TABLE oauth_states ADD COLUMN platform text NOT NULL DEFAULT 'youtube';

-- inbox: delivered to the TikTok app as a draft, waiting for the owner to post it.
ALTER TABLE posts DROP CONSTRAINT posts_state_check;
ALTER TABLE posts ADD CONSTRAINT posts_state_check CHECK (state IN
  ('pending', 'uploading', 'uploaded', 'scheduled', 'published', 'private', 'inbox', 'removing', 'removed', 'failed'));
ALTER TABLE posts ADD COLUMN url text;

-- background: calm music under a narrated lesson. phonk: the song an edit is cut to.
ALTER TABLE songs ADD COLUMN kind text NOT NULL DEFAULT 'phonk' CHECK (kind IN ('phonk', 'background'));

UPDATE shows SET settings = settings || '{"platforms": ["youtube", "instagram", "tiktok"]}' WHERE type = 'chess';
CREATE UNIQUE INDEX shows_type ON shows (type);
ALTER TABLE maker_tasks ADD COLUMN song_kind text;
UPDATE maker_tasks SET song_kind = 'phonk' WHERE kind = 'topup';
