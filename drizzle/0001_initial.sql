-- Rush Strike Offline: schema inicial deste jogo (conta, pontos e
-- Top Regional próprios, separados do Rush Strike online).
-- Gerado do schema final do código clonado, sem nenhuma linha
-- de conta/pontos: todo mundo nasce do zero neste jogo.

CREATE TABLE "rooms" (
  code TEXT PRIMARY KEY,
  phase TEXT NOT NULL DEFAULT 'waiting',
  round INTEGER NOT NULL DEFAULT 1,
  score0 INTEGER NOT NULL DEFAULT 0,
  score1 INTEGER NOT NULL DEFAULT 0,
  phase_at INTEGER NOT NULL DEFAULT 0,
  winner INTEGER,
  arena TEXT NOT NULL DEFAULT 'classica',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE "room_players" (
  code TEXT NOT NULL,
  slot INTEGER NOT NULL,
  token TEXT NOT NULL,
  name TEXT,
  verified INTEGER NOT NULL DEFAULT 0,
  weapon TEXT NOT NULL DEFAULT 'fuzil',
  snap_x REAL,
  snap_y REAL,
  snap_vx REAL,
  snap_vy REAL,
  snap_angle REAL,
  snap_aim REAL,
  snap_hp REAL,
  snap_dead INTEGER,
  snap_firing INTEGER,
  snap_locked INTEGER,
  snap_shield INTEGER,
  snap_gelo INTEGER,
  snap_grenades INTEGER,
  snap_kits INTEGER,
  snap_weapon TEXT,
  snap_reward INTEGER,
  snap_character TEXT,
  snap_skin TEXT,
  rematch INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL, avatar_blob_key TEXT,
  PRIMARY KEY (code, slot)
);
--> statement-breakpoint
CREATE TABLE "room_events" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  slot INTEGER NOT NULL,
  type TEXT NOT NULL,
  x REAL,
  y REAL,
  tx REAL,
  ty REAL,
  dur REAL,
  wall_id INTEGER,
  dmg REAL,
  shield_hp REAL,
  emoji TEXT,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE "room_event_bullets" (
  event_id INTEGER NOT NULL,
  idx INTEGER NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  vx REAL NOT NULL,
  vy REAL NOT NULL,
  life REAL NOT NULL,
  homing INTEGER NOT NULL DEFAULT 0,
  home REAL NOT NULL DEFAULT 0,
  speed REAL NOT NULL,
  dmg INTEGER NOT NULL,
  wdmg INTEGER NOT NULL,
  PRIMARY KEY (event_id, idx)
);
--> statement-breakpoint
CREATE TABLE "players" (
  token TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 1000,
  xp INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  country TEXT NOT NULL DEFAULT 'BR',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE "match_queue" (
  token TEXT PRIMARY KEY,
  name TEXT,
  weapon TEXT NOT NULL DEFAULT 'fuzil',
  arena TEXT NOT NULL DEFAULT 'classica',
  points INTEGER NOT NULL DEFAULT 1000,
  verified INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'searching',
  room_code TEXT,
  slot INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
, avatar_blob_key TEXT);
--> statement-breakpoint
CREATE TABLE "profiles" (
  profile_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 1000,
  xp INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  country TEXT NOT NULL DEFAULT 'BR',
  verified INTEGER NOT NULL DEFAULT 0,
  set_weapon TEXT,
  set_red_weapon TEXT,
  set_fps INTEGER,
  set_quality TEXT,
  set_show_fps INTEGER,
  set_music_on INTEGER,
  set_arena TEXT,
  set_character TEXT,
  set_red_character TEXT,
  set_skin TEXT,
  set_controls_opacity REAL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
, set_difficulty TEXT, avatar_blob_key TEXT, password_hash TEXT, player_id INTEGER);
--> statement-breakpoint
CREATE TABLE "profile_saves" (
  key_hash TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profile_control_spots" (
  profile_id TEXT NOT NULL,
  control TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  scale REAL NOT NULL,
  PRIMARY KEY (profile_id, control)
);
--> statement-breakpoint
CREATE TABLE "action_attempts" (
  purpose TEXT NOT NULL,
  subject TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (purpose, subject)
);
--> statement-breakpoint
CREATE TABLE "ranked_matches" (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  profile_id TEXT,
  name TEXT,
  kind TEXT NOT NULL DEFAULT 'bot',
  room_code TEXT,
  slot INTEGER,
  status TEXT NOT NULL DEFAULT 'active',
  points_before INTEGER NOT NULL DEFAULT 1000,
  delta INTEGER NOT NULL DEFAULT 0,
  points_after INTEGER,
  hidden_at INTEGER,
  heartbeat_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  resolved_at INTEGER
);
--> statement-breakpoint
CREATE INDEX room_events_code_id ON room_events (code, id);
--> statement-breakpoint
CREATE INDEX players_points_idx ON players (points DESC);
--> statement-breakpoint
CREATE INDEX ranked_matches_status_idx ON ranked_matches (status, updated_at);
--> statement-breakpoint
CREATE INDEX ranked_matches_token_idx ON ranked_matches (token, status);
--> statement-breakpoint
CREATE INDEX rooms_phase_idx ON rooms (phase, updated_at);
--> statement-breakpoint
CREATE INDEX profiles_name_idx ON profiles (lower(name));
--> statement-breakpoint
CREATE INDEX profiles_points_idx ON profiles (points DESC);
--> statement-breakpoint
CREATE INDEX profile_saves_profile_idx ON profile_saves (profile_id);
--> statement-breakpoint
CREATE TABLE owner_repairs (subject TEXT PRIMARY KEY, repaired_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX profiles_player_id_idx ON profiles (player_id);
--> statement-breakpoint
CREATE TABLE profile_friends (requester_player_id INTEGER NOT NULL, addressee_player_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (requester_player_id, addressee_player_id));
