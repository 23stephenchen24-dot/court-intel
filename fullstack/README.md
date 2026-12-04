# Court Intel 全栈原型

概率实验室默认展示 Stephen Curry。按球员英文名或球队缩写搜索，可切换到其他已导入球员的最近一场比赛。概率模型只读取目标比赛之前的比赛，从最近最多 40 场计算指数衰减加权的得分分布。历史赛果仅用于对照。情景模式对历史得分按假设上场时间和相对节奏缩放，尚未回测或校准。

## 本地运行

需要 Node.js、Python 和 PostgreSQL。若使用 Docker，在本目录设置本地 PostgreSQL 密码并启动数据库：

```sh
export POSTGRES_PASSWORD='choose-a-local-password'
docker compose up -d db
export DATABASE_URL="postgresql://court_intel:${POSTGRES_PASSWORD}@127.0.0.1:5432/court_intel"
python3 -m venv .venv
.venv/bin/python -m pip install -r api/requirements.txt
.venv/bin/python api/ingest.py --season 2025-26
.venv/bin/python api/ingest.py --season 2026-27
.venv/bin/python api/schedule.py
.venv/bin/python -m uvicorn main:app --app-dir api --host 127.0.0.1 --port 8001
```

另一个终端进入 `web`，运行 `npm ci` 和 `npm run dev`，打开 http://localhost:3000。已有 PostgreSQL 时，设置其连接地址即可跳过 Docker。密码含 URL 特殊字符时，请在 `DATABASE_URL` 中对密码进行百分号编码。

页面通过 Next.js 的同源转发调用 FastAPI。默认绑定本机，暂无公网部署配置。自动抓取、关注列表与回测属于后续阶段。

导入默认收录指定赛季全联盟有实际上场时间的球员。调试单个球员时可加 `--player-id 201939`。重复导入按球员 ID 和比赛 ID 更新。

用 `python api/schedule.py --date YYYY-MM-DD` 同步指定日期的 NBA 官方赛程。命令成功后页面会显示该日比赛或已核实的空赛程，未同步日期会单独提示。在赛程卡片选择「查看赛前概率」后，可查看已核对预计出场状态的球员。缺阵、存疑、未核对或已经开赛的比赛不展示赛前概率。

赛前预计出场状态目前通过 `python api/verify_player.py --game-id GAME_ID --player-id PLAYER_ID --team SAS --status expected --source NBA_URL` 手动记录。使用对应比赛的 NBA 官方来源，预测以实际出场为前提。
