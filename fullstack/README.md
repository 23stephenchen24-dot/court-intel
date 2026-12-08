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

页面通过 Next.js 的同源转发调用 FastAPI。默认绑定本机，暂无公网部署配置。自动抓取、关注列表与校准模型属于后续阶段。

导入默认收录指定赛季全联盟有实际上场时间的球员。调试单个球员时可加 `--player-id 201939`。重复导入按球员 ID 和比赛 ID 更新。

用 `python api/schedule.py --date YYYY-MM-DD` 同步指定日期的 NBA 官方赛程。命令成功后页面会显示该日比赛或已核实的空赛程，未同步日期会单独提示。在赛程卡片选择「查看赛前概率」后，可查看已核对预计出场状态的球员。缺阵、存疑、未核对或已经开赛的比赛不展示赛前概率。

赛前预计出场状态目前通过 `python api/verify_player.py --game-id GAME_ID --player-id PLAYER_ID --team SAS --status expected --source NBA_URL` 手动记录。使用对应比赛的 NBA 官方来源，预测以实际出场为前提。

运行 `python api/backtest.py --start 2026-10-01 --through 2026-12-03` 生成本机得分回测。报告使用最近最多 40 场、至少 5 场此前实际出场的记录，每条目标线按赛前样本场均得分向下取整后加 0.5。两种模型使用相同的样本和目标线，等权基准给每场同样权重。计算对数损失时将实际结果的预测概率下限设为 0.000001，避免取零的对数。报告中的校准图用于诊断。加上 `--calibrate-through 2026-11-11` 可将同一回测窗口分成两个阶段，在前段拟合单调校准映射，再用后段比赛分别计算调整前后的误差。校准实验只评估基于赛前场均得分设定的目标线。页面上的概率计算器使用原始分布。

## 数据回归测试

在 `fullstack` 目录运行 `PYTHONPATH=api .venv/bin/python -m unittest discover -s api/tests`。使用少量测试样例检查逐场记录、空赛程和回测时间切分，无需数据库或网络。实际数据验证请另外执行导入、赛程同步和回测命令。

首次打开当天赛程时，如果当天记录尚未同步，API 会按美国中部日期向 NBA 请求并保存结果。历史或未来日期仍使用已同步记录。当天同步失败时可刷新重试。

## Official availability and historical context

Sync the slate, then run `python api/ingest_injuries.py OFFICIAL_NBA_PDF_URL` with the latest PDF listed on NBA.com’s injury-report page. The import uses only explicit designations matched to the game and player, and an older report cannot overwrite a newer one. A player absent from the report remains unverified in Court Intel. Reports currently require a manual import.

The Probability Lab displays actual recent point totals, last-five and last-ten threshold counts, and average minutes. For game-specific views it excludes records on and after the selected date. Historical hit counts are descriptive and remain separate from the model’s forecast.

The English dashboard supports PTS, REB, AST and PRA forecasts and game logs. Re-run the NBA season imports after upgrading an existing database to backfill rebounds and assists. PRA adds points, rebounds and assists from the same game. The Model Accuracy report currently evaluates PTS only.

The game board shows players and supported lines from a dated DraftKings Network public snapshot. Entries are checked against the NBA matchup and local player team data. Snapshots are not live and are never reused for a different date. Alternate lines such as 25+ open at the equivalent 24.5 threshold while retaining their publisher’s notation.

### 公开站数据同步

GitHub Actions 的 `Sync NBA data` 每小时刷新前两天、当天和未来五天的赛程及完赛比分，每天 13:37 UTC 导入当前赛季常规赛球员数据。同步以美国中部时间计算赛程日期，每次同步可以重复执行。NBA 请求失败会在 Actions 中标记失败，数据库保留此前成功写入的数据。

工作流文件需要放在 GitHub 仓库的默认分支，运行时检出 Render 所使用的 `fullstack` 分支。在仓库 **Settings → Secrets and variables → Actions** 添加 `COURT_INTEL_DATABASE_URL`，值为 Render Postgres 的 **External Database URL**。可从 **Actions → Sync NBA data → Run workflow** 手动验证一次。比赛结束后的球员统计随常规赛日志导入，数据还没同步时，网页会明确提示。伤病报告和盘口快照仍按原有流程导入。
