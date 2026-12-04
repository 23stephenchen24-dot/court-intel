# Court Intel 全栈原型

首个里程碑回放 Stephen Curry 在 2025–26 常规赛的最后一场出赛。概率模型只读取目标比赛之前的比赛，从最近最多 40 场计算指数衰减加权的得分分布。历史赛果仅用于对照。情景模式对历史得分按假设上场时间和相对节奏缩放，尚未回测或校准。

## 本地运行

需要 Node.js、Python 和 PostgreSQL。若使用 Docker，在本目录设置本地 PostgreSQL 密码并启动数据库：

```sh
export POSTGRES_PASSWORD='choose-a-local-password'
docker compose up -d db
export DATABASE_URL="postgresql://court_intel:${POSTGRES_PASSWORD}@127.0.0.1:5432/court_intel"
python3 -m venv .venv
.venv/bin/python -m pip install -r api/requirements.txt
.venv/bin/python api/ingest.py
.venv/bin/python -m uvicorn main:app --app-dir api --host 127.0.0.1 --port 8001
```

另一个终端进入 `web`，运行 `npm ci` 和 `npm run dev`，打开 http://localhost:3000。已有 PostgreSQL 时，设置其连接地址即可跳过 Docker。密码含 URL 特殊字符时，请在 `DATABASE_URL` 中对密码进行百分号编码。

页面通过 Next.js 的同源转发调用 FastAPI。默认绑定本机，暂无公网部署配置。每日赛程、自动抓取、全量球员搜索、关注列表与回测属于后续阶段。
