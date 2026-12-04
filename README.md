# Court Intel

NBA 球员单场数据概率预测。给定球员、指标和目标线，输出达标概率。

**核心设计：Python 只算分布参数（均值 / 标准差），概率在浏览器里实时计算。**
所以拖滑块是零延迟的，一个球员能回答无限多条线。

---

## 快速开始

```bash
# 1. 环境
python3 -m venv .venv && source .venv/bin/activate
pip install nba_api pandas numpy

# 2. 拉数据（输出 players.csv）
python fetch.py --season 2025-26

# 3. 算分布参数（输出 data.json）
python calc.py

# 4. 本地预览
python -m http.server 8000
# 打开 http://localhost:8000
```

页面会自动读取同目录的 `data.json`；读不到时使用内嵌的演示数据，所以永远有东西可看。

---

## 上线（GitHub Pages）

```bash
git init
git add .
git commit -m "v0.1: probability engine"
gh repo create court-intel --public --source=. --push
```

仓库 Settings → Pages → Source 选 `main` / `root` → Save。
一分钟内可通过 `https://<用户名>.github.io/court-intel` 访问。

> 必须用 `python -m http.server` 预览，直接双击打开 `file://` 时浏览器会拦截 `fetch`。

---

## 文件

| 文件 | 作用 |
|---|---|
| `fetch.py` | 拉逐场数据 → `players.csv` |
| `calc.py` | EWMA 算均值/标准差 → `data.json` |
| `index.html` | 单文件页面（CSS/JS 内联），读 `data.json` 渲染 |
| `players.csv` | 中间产物，可加入 `.gitignore` |
| `data.json` | 页面唯一数据源，需提交 |

---

## 数据契约

```json
{
  "updated_at": "2026-12-04T14:00:00Z",
  "players": [{
    "id": 201939,
    "name": "Stephen Curry",
    "team": "GSW",
    "opp": "BOS",
    "home": true,
    "games_played": 18,
    "points":   { "mean": 26.4, "sd": 8.2, "games": 18 },
    "rebounds": { "mean": 4.6,  "sd": 2.1, "games": 18 },
    "assists":  { "mean": 6.1,  "sd": 2.8, "games": 18 },
    "pra":      { "mean": 37.1, "sd": 10.4, "games": 18 }
  }]
}
```

**`data.json` 里永远不出现 `prob` 字段。** 概率由前端计算：

```
z = (line - mean) / sd
P(X > line) = 1 - Φ(z)
```

---

## 更新数据

```bash
python fetch.py && python calc.py && git add data.json && git commit -m "update" && git push
```

---

## 后续可加（按性价比排序）

1. 伤病 / 首发信息（准度提升最大）
2. 分钟分布模型（不再假设打满）
3. 负二项分布（修正低分段概率）
4. 校准曲线页面（证明"准"）
5. GitHub Actions 自动更新
6. 自定义域名
7. 赛中实时（Cloudflare Worker）

---

## 局限

- 未接入实时伤病与首发，分钟数按历史估计
- 数据源为 NBA 官方接口的免费封装，有延迟且可能限流
- 页面内所有数值仅作分析参考，**不构成任何投注建议**
