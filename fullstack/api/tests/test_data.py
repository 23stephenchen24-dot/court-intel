import json
import unittest
from unittest.mock import patch
from datetime import date

import pandas as pd

from backtest import evaluate, evaluate_calibration
from ingest import normalize_games
from main import get_schedule
from schedule import normalize_schedule, parse_games_page


class GameLogTests(unittest.TestCase):
    def setUp(self):
        self.row = {
            "PLAYER_ID": 7, "GAME_ID": "0022600001", "GAME_DATE": "2026-11-01T00:00:00",
            "PLAYER_NAME": "Test Player", "TEAM_ABBREVIATION": "SAS",
            "MATCHUP": "SAS @ DAL", "PTS": 0, "REB": 0, "AST": 0, "MIN": 4.5,
        }

    def test_zero_points_is_a_valid_result(self):
        self.assertEqual(normalize_games(pd.DataFrame([self.row]))[0][-2:], (0, 4.5))

    def test_rejects_duplicate_player_game(self):
        with self.assertRaisesRegex(ValueError, "duplicate"):
            normalize_games(pd.DataFrame([self.row, self.row]))

    def test_rejects_fractional_points_and_blank_team(self):
        for invalid in ({"PTS": 1.5}, {"TEAM_ABBREVIATION": " "}):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                normalize_games(pd.DataFrame([{**self.row, **invalid}]))


class ScheduleTests(unittest.TestCase):
    def test_official_games_page_rejects_an_incomplete_slate(self):
        day = date(2026, 12, 30)
        page = {
            "hasError": False,
            "selectedDate": day.isoformat(),
            "allGamesInCurrentYear": {"2026": {}},
            "gameCardFeed": {"nextPageToken": None, "modules": []},
        }

        def html():
            data = {"props": {"pageProps": page}}
            return '<script id="__NEXT_DATA__" type="application/json">' + json.dumps(data) + "</script>"

        self.assertEqual(normalize_schedule(parse_games_page(html(), day), day), [])
        page["allGamesInCurrentYear"]["2026"][day.isoformat()] = 1
        with self.assertRaisesRegex(ValueError, "incomplete schedule"):
            parse_games_page(html(), day)

    def test_verified_empty_schedule(self):
        day = date(2026, 8, 15)
        board = {"gameDate": day.isoformat(), "leagueId": "00", "games": []}
        self.assertEqual(normalize_schedule(board, day), [])
        with self.assertRaisesRegex(ValueError, "different league or date"):
            normalize_schedule(board, date(2026, 8, 16))

    def test_nba_cup_game_can_be_scheduled_before_teams_are_known(self):
        day = date(2026, 12, 11)
        game = {
            "gameId": "0062600001", "gameTimeUTC": "2026-12-12T01:00:00Z", "gameStatus": 1,
            "gameStatusText": "8:00 pm ET", "gameLabel": "Emirates NBA Cup",
            "awayTeam": {"teamTricode": ""}, "homeTeam": {"teamTricode": ""},
        }
        board = {"gameDate": day.isoformat(), "leagueId": "00", "games": [game]}
        self.assertEqual(normalize_schedule(board, day)[0][3:], ("TBD", "TBD", 1, "NBA Cup · Teams TBD", None, None))
        game["gameLabel"] = ""
        with self.assertRaisesRegex(ValueError, "invalid matchup"):
            normalize_schedule(board, day)

    def test_final_score_comes_from_official_team_totals(self):
        day = date(2026, 12, 7)
        game = {
            "gameId": "0022600001", "gameTimeUTC": "2026-12-08T01:00:00Z", "gameStatus": 3,
            "gameStatusText": "Final",
            "awayTeam": {"teamTricode": "GSW", "score": 105},
            "homeTeam": {"teamTricode": "NOP", "score": 113},
        }
        board = {"gameDate": day.isoformat(), "leagueId": "00", "games": [game]}
        self.assertEqual(normalize_schedule(board, day)[0][-2:], (105, 113))
        del game["homeTeam"]["score"]
        with self.assertRaisesRegex(ValueError, "invalid final score"):
            normalize_schedule(board, day)

    def test_missing_today_is_synced_and_empty_result_is_cached(self):
        day = date(2026, 12, 7)
        empty_slate = [("synced", None, None, None, None, None, None, None, None)]
        with (patch("main.today", return_value=day),
              patch("main.read_schedule", side_effect=[[], [], empty_slate, empty_slate]),
              patch("main.sync_schedule") as sync):
            first = get_schedule()
            self.assertEqual(first, get_schedule(day))
            self.assertEqual(first["games"], [])
            self.assertIsNotNone(first["synced_at"])
            sync.assert_called_once_with(day)


class BacktestTests(unittest.TestCase):
    def test_same_day_results_do_not_change_the_predictions(self):
        day = date(2026, 11, 6)
        prior = [(7, date(2026, 11, i), i) for i in range(1, 6)]
        low = evaluate(prior + [(7, day, 0)] * 2, day, day)
        high = evaluate(prior + [(7, day, 90)] * 2, day, day)
        for model in ("model", "baseline"):
            low_bin, high_bin = low[model]["bins"][0], high[model]["bins"][0]
            self.assertEqual(low_bin["count"], 2)
            self.assertEqual(low_bin["mean_probability"], high_bin["mean_probability"])
            self.assertEqual((low_bin["observed_rate"], high_bin["observed_rate"]), (0, 1))

    def test_calibration_is_independent_of_held_out_outcomes(self):
        start = date(2026, 11, 1)
        split = date(2026, 11, 2)
        day = date(2026, 11, 3)
        fit = [(0.25, 0), (0.75, 1)] * 60
        low = evaluate_calibration(start, split, fit, [(day, 7, 0.5, 0)] * 100)
        high = evaluate_calibration(start, split, fit, [(day, 7, 0.5, 1)] * 100)
        self.assertEqual(low["adjusted"]["bins"][0]["mean_probability"],
                         high["adjusted"]["bins"][0]["mean_probability"])


if __name__ == "__main__":
    unittest.main()
