CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  name TEXT,
  picture TEXT,
  created_at INTEGER NOT NULL,
  ip_hash TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS polls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  question TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS poll_options (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  poll_id INTEGER NOT NULL,
  text TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS votes (
  poll_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  option_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (poll_id, user_id)
);

CREATE TABLE IF NOT EXISTS petitions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  author_id INTEGER,
  goal INTEGER NOT NULL DEFAULT 10,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS signatures (
  petition_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (petition_id, user_id)
);

-- Telegram-бот: кому слать уведомления и служебное состояние (очередь, время последней отправки)
CREATE TABLE IF NOT EXISTS tg_subscribers (chat_id INTEGER PRIMARY KEY, name TEXT, created_at INTEGER);
CREATE TABLE IF NOT EXISTS tg_state (k TEXT PRIMARY KEY, v TEXT);

-- Мини-игра «Симулятор Саниного Сларка»
CREATE TABLE IF NOT EXISTS game_runs (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  started_at INTEGER NOT NULL,
  finished INTEGER NOT NULL DEFAULT 0,
  score INTEGER
);
CREATE INDEX IF NOT EXISTS game_runs_user ON game_runs (user_id, started_at);
CREATE TABLE IF NOT EXISTS game_scores (
  user_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  best INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS game_scores_best ON game_scores (best DESC, updated_at);

-- Доска позора: скрины
CREATE TABLE IF NOT EXISTS shots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  author TEXT NOT NULL,
  caption TEXT NOT NULL,
  cat TEXT NOT NULL,
  mime TEXT NOT NULL,
  w INTEGER, h INTEGER,
  img BLOB NOT NULL,
  created_at INTEGER NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  reports INTEGER NOT NULL DEFAULT 0,
  tg_milestone INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS shots_created ON shots (hidden, created_at);
CREATE INDEX IF NOT EXISTS shots_user ON shots (user_id, created_at);
CREATE TABLE IF NOT EXISTS shot_tomatoes (
  shot_id INTEGER NOT NULL, user_id INTEGER NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY (shot_id, user_id)
);
CREATE TABLE IF NOT EXISTS shot_reports (
  shot_id INTEGER NOT NULL, user_id INTEGER NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY (shot_id, user_id)
);

-- Слоты «Однорукий Саня»
CREATE TABLE IF NOT EXISTS slot_banks (
  user_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  bank INTEGER NOT NULL,
  broke_at INTEGER NOT NULL DEFAULT 0,
  best INTEGER NOT NULL DEFAULT 0,
  spins INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS slot_banks_bank ON slot_banks (bank DESC, updated_at);
