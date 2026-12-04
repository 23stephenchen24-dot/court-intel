#!/usr/bin/env python3
"""
fetch.py — 从 NBA 官方接口拉取球员逐场数据，输出 players.csv

用法：
    python fetch.py                       # 拉默认 12 名球员，当前赛季
    python fetch.py --season 2025-26
    python fetch.py --players 201939 2544 # 自定义球员 id

球员 id 查询：https://www.nba.com/stats/ 里任意球员主页 URL 中的数字。

NBA 接口请求失败时最多重试两次，每次间隔两秒。
"""

import argparse
import sys
import time

import pandas as pd
from nba_api.stats.endpoints import playergamelogs
from requests.exceptions import RequestException

DEFAULT_PLAYERS = {
    201939: "Stephen Curry",
    203999: "Nikola Jokic",
    1629029: "Luka Doncic",
    1641705: "Victor Wembanyama",
    203507: "Giannis Antetokounmpo",
    1628983: "Shai Gilgeous-Alexander",
    1628369: "Jayson Tatum",
    1630162: "Anthony Edwards",
    1630169: "Tyrese Haliburton",
    2544: "LeBron James",
    203954: "Joel Embiid",
    1628973: "Jalen Brunson",
}


def pull(season: str) -> pd.DataFrame:
    """一次获取整个常规赛的日志，再筛选需要的球员。"""
    for attempt in range(3):
        try:
            return playergamelogs.PlayerGameLogs(
                season_nullable=season,
                season_type_nullable="Regular Season",
                timeout=25,
            ).get_data_frames()[0]
        except RequestException as error:
            if attempt == 2:
                raise
            print(f"NBA 请求失败，2 秒后重试：{error}", file=sys.stderr)
            time.sleep(2)


def normalize(raw: pd.DataFrame) -> pd.DataFrame:
    matchup = raw["MATCHUP"].str.extract(
        r"^(?P<team>\S+)\s+(?P<venue>vs\.|@)\s+(?P<opp>\S+)$"
    )
    if matchup.isna().any().any() or not matchup["team"].eq(raw["TEAM_ABBREVIATION"]).all():
        raise ValueError("NBA 返回了无法识别的 MATCHUP")

    out = pd.DataFrame({
        "game_date": pd.to_datetime(raw["GAME_DATE"]).dt.strftime("%Y-%m-%d"),
        "player_id": raw["PLAYER_ID"],
        "player_name": raw["PLAYER_NAME"],
        "team": raw["TEAM_ABBREVIATION"],
        "opp": matchup["opp"],
        "home": matchup["venue"].eq("vs.").astype(int),
        "pts": raw["PTS"],
        "reb": raw["REB"],
        "ast": raw["AST"],
    })
    if out.isna().any().any() or out["player_name"].str.strip().eq("").any():
        raise ValueError("NBA 日志包含空字段")
    return out.sort_values(["player_name", "game_date"])


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--season", default="2025-26", help="如 2025-26")
    ap.add_argument("--players", nargs="*", type=int, default=None)
    ap.add_argument("--out", default="players.csv")
    args = ap.parse_args()

    ids = args.players or list(DEFAULT_PLAYERS)
    try:
        raw = pull(args.season)
        if raw.empty:
            raise ValueError("NBA 返回空赛季日志")
        selected = raw.loc[raw["PLAYER_ID"].isin(ids)]
        missing = sorted(set(ids) - set(selected["PLAYER_ID"]))
        if missing:
            names = ", ".join(DEFAULT_PLAYERS.get(pid, str(pid)) for pid in missing)
            print(f"该赛季常规赛日志没有这些球员：{names}", file=sys.stderr)
            if args.players:
                raise ValueError("指定球员缺少常规赛日志")
        if selected.empty:
            raise ValueError("未找到所选球员的常规赛日志")
        out = normalize(selected)
        if not args.players and len(out) <= 500:
            raise ValueError(f"常规赛日志只有 {len(out)} 行，必须超过 500 行")
    except (RequestException, ValueError, KeyError, IndexError) as error:
        print(f"抓取失败：{type(error).__name__}: {error}", file=sys.stderr)
        return 1

    out.to_csv(args.out, index=False)
    print(f"写入 {args.out}：{len(out)} 行，{out['player_id'].nunique()} 名球员")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
