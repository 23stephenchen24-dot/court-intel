CREATE TABLE IF NOT EXISTS player_games (
    player_id bigint NOT NULL,
    game_id text NOT NULL,
    game_date date NOT NULL,
    player_name text NOT NULL,
    team text NOT NULL,
    matchup text NOT NULL,
    points integer NOT NULL CHECK (points >= 0),
    minutes double precision NOT NULL CHECK (minutes > 0),
    ingested_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (player_id, game_id)
);

CREATE INDEX IF NOT EXISTS player_games_replay_idx
    ON player_games (player_id, game_date DESC, game_id DESC);

CREATE TABLE IF NOT EXISTS schedule_syncs (
    slate_date date PRIMARY KEY,
    synced_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS scheduled_games (
    slate_date date NOT NULL REFERENCES schedule_syncs(slate_date),
    game_id text NOT NULL,
    tipoff_utc timestamptz NOT NULL,
    away_team text NOT NULL,
    home_team text NOT NULL,
    status_code integer NOT NULL,
    status_text text NOT NULL,
    PRIMARY KEY (slate_date, game_id)
);

CREATE TABLE IF NOT EXISTS game_player_status (
    game_id text NOT NULL,
    player_id bigint NOT NULL,
    team text NOT NULL,
    status text NOT NULL CHECK (status IN ('expected', 'questionable', 'out')),
    source_url text NOT NULL,
    verified_at timestamptz NOT NULL,
    PRIMARY KEY (game_id, player_id)
);

CREATE TABLE IF NOT EXISTS points_backtests (
    model_version text NOT NULL,
    start_date date NOT NULL,
    through_date date NOT NULL,
    generated_at timestamptz NOT NULL,
    report jsonb NOT NULL,
    PRIMARY KEY (model_version, start_date, through_date),
    CHECK (start_date <= through_date)
);

ALTER TABLE game_player_status ADD COLUMN IF NOT EXISTS reported_status text;

ALTER TABLE player_games ADD COLUMN IF NOT EXISTS rebounds integer CHECK (rebounds >= 0);
ALTER TABLE player_games ADD COLUMN IF NOT EXISTS assists integer CHECK (assists >= 0);

ALTER TABLE scheduled_games ADD COLUMN IF NOT EXISTS away_score integer CHECK (away_score >= 0);
ALTER TABLE scheduled_games ADD COLUMN IF NOT EXISTS home_score integer CHECK (home_score >= 0);

CREATE INDEX IF NOT EXISTS player_games_box_score_idx ON player_games (game_id, game_date);
