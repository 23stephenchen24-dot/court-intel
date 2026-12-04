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
