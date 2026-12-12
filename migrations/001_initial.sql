CREATE TABLE profiles (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 50),
  bio TEXT NOT NULL DEFAULT '' CHECK (char_length(bio) <= 300),
  avatar BYTEA,
  difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy','medium','hard')),
  created_at BIGINT NOT NULL
);
CREATE TABLE user_sessions (
  session_id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);
CREATE INDEX user_sessions_user ON user_sessions(user_id);
CREATE TABLE password_recoveries (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  expires_at BIGINT NOT NULL
);
CREATE TABLE puzzles (
  id UUID PRIMARY KEY,
  creator_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  book TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  color TEXT NOT NULL,
  cover TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy','medium','hard')),
  data TEXT NOT NULL CHECK (jsonb_typeof(data::jsonb) = 'object'),
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1)),
  created_at BIGINT NOT NULL
);
CREATE INDEX puzzles_feed ON puzzles(published, created_at DESC);
CREATE INDEX puzzles_creator ON puzzles(creator_id);
CREATE TABLE saved (
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  puzzle_id UUID REFERENCES puzzles(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL,
  PRIMARY KEY(user_id, puzzle_id)
);
CREATE TABLE attempts (
  id UUID PRIMARY KEY,
  puzzle_id UUID NOT NULL REFERENCES puzzles(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  owner_key TEXT NOT NULL,
  started_at BIGINT NOT NULL,
  completed_at BIGINT,
  elapsed_ms BIGINT CHECK (elapsed_ms IS NULL OR elapsed_ms >= 0),
  found TEXT NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(found::jsonb) = 'object')
);
CREATE INDEX attempts_owner ON attempts(owner_key, puzzle_id);
CREATE INDEX attempts_leaderboard ON attempts(puzzle_id, completed_at);
CREATE UNIQUE INDEX attempts_one_active ON attempts(owner_key, puzzle_id) WHERE completed_at IS NULL;
CREATE TABLE vocabulary (word TEXT PRIMARY KEY, data TEXT NOT NULL);
-- Only the server connects directly. Browser Data API access has no policies.
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_recoveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE puzzles ENABLE ROW LEVEL SECURITY;
ALTER TABLE saved ENABLE ROW LEVEL SECURITY;
ALTER TABLE attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE vocabulary ENABLE ROW LEVEL SECURITY;
