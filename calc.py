#!/usr/bin/env python3
"""
calc.py — players.csv -> data.json

把逐场数据压缩成分布参数（均值 + 标准差），不计算任何概率。
概率由浏览器根据用户拖动的目标线实时算出。

只用标准库，不需要装任何包，clone 下来就能跑。

用法：
    python calc.py
    python calc.py --alpha 0.10 --out data.json
"""

import argparse
import csv
import json
import math
from collections import defaultdict
from datetime import datetime, timezone

STATS = (("points", "pts"), ("rebounds", "reb"), ("assists", "ast"), ("pra", None))


def ewma_moments(values, alpha):
    """指数加权均值与标准差：近的比赛权重高，比简单平均更贴近当下状态。"""
    if not values:
        return None
    mean = values[0]
    var = 0.0
    for v in values[1:]:
        var = alpha * (v - mean) ** 2 + (1 - alpha) * var
        mean = alpha * v + (1 - alpha) * mean
    return {
        "mean": round(mean, 2),
        "sd": round(math.sqrt(var), 2),
        "games": len(values),
    }


def load_rows(path):
    with open(path, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    required = {"game_date", "player_id", "player_name", "pts", "reb", "ast"}
    missing = required - set(rows[0].keys() if rows else [])
    if missing:
        raise SystemExit(f"players.csv 缺少字段：{sorted(missing)}")
    return rows


def build(rows, alpha):
    per_player = defaultdict(list)
    for r in rows:
        pts, reb, ast = int(r["pts"]), int(r["reb"]), int(r["ast"])
        r["pra"] = pts + reb + ast
        per_player[(int(r["player_id"]), r["player_name"])].append(r)

    out = []
    for (pid, name), games in per_player.items():
        games.sort(key=lambda r: r["game_date"])
        latest = games[-1]

        entry = {
            "id": pid,
            "name": name,
            "team": latest.get("team", "—"),
            "opp": latest.get("opp", "TBD"),
            "home": latest.get("home", "1") in ("1", "True", "true"),
            "games_played": len(games),
            "last_game": latest["game_date"],
        }
        for key, col in STATS:
            field = col or key
            entry[key] = ewma_moments([float(g[field]) for g in games], alpha)

        out.append(entry)

    out.sort(key=lambda p: (p.get("points") or {}).get("mean", 0), reverse=True)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", default="players.csv")
    ap.add_argument("--out", default="data.json")
    ap.add_argument("--alpha", type=float, default=0.12,
                    help="EWMA 衰减系数，越大越看重最近几场")
    args = ap.parse_args()

    if not (0 < args.alpha <= 1):
        raise SystemExit("--alpha 必须在 (0, 1] 之间")
    if args.alpha < 0.03:
        print(f"提示：alpha={args.alpha} 会让十几场之前的比赛几乎等权，接近简单平均。")

    payload = {
        "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "alpha": args.alpha,
        "players": build(load_rows(args.csv), args.alpha),
    }

    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    print(f"写入 {args.out}：{len(payload['players'])} 名球员，alpha={args.alpha}")
    for p in payload["players"][:3]:
        pts = p["points"]
        print(f"  {p['name']:<24} 得分 {pts['mean']:>5.1f} ± {pts['sd']:>4.1f}  ({pts['games']} 场)")


if __name__ == "__main__":
    main()
