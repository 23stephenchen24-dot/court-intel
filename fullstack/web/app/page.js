"use client";

import { useEffect, useState } from "react";
import Schedule from "./schedule";
import Accuracy from "./accuracy";
import PlayerHistory from "./history";

const defaultPlayerId = 201939;
const percent = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 1 });

const sections = [
  ["daily", "每日预测"], ["lab", "概率实验室"], ["schedule", "比赛对阵"],
  ["history", "球员历史"], ["accuracy", "模型表现"], ["watchlist", "关注列表"],
];
const featuredIds = [201939, 203999, 1629029, 1641705, 1630162, 1628983];
const watchKey = "court-intel-watchlist";

function activeSection() {
  const hash = window.location.hash.slice(1);
  if (hash === "scenario" || hash === "source") return "lab";
  return sections.some(([id]) => id === hash) ? hash : "daily";
}

function Distribution({ bins, line }) {
  const ceiling = Math.max(line + 2, ...bins.map(bin => bin.points + 2));
  const peak = Math.max(...bins.map(bin => bin.probability));
  const x = points => 28 + 580 * points / ceiling;
  const width = Math.max(2, 460 / ceiling);
  const ticks = Array.from({ length: 5 }, (_, index) => Math.round(index * ceiling / 4));

  return <svg viewBox="0 0 640 200" role="img" aria-label="得分概率分布，绿色柱状区域超过目标线">
    <line x1="28" y1="168" x2="608" y2="168" stroke="#45566e" />
    {bins.map(bin => {
      const height = 125 * bin.probability / peak;
      return <rect key={bin.points} x={x(bin.points) - width / 2} y={168 - height}
        width={width} height={height} rx="2" fill={bin.points > line ? "#65dfa4" : "#6688b4"}>
        <title>{bin.points} 分 · {percent.format(bin.probability)}</title>
      </rect>;
    })}
    <line x1={x(line)} x2={x(line)} y1="24" y2="168" stroke="#f4c776" strokeDasharray="5 4" />
    <text x={x(line)} y="16" textAnchor="middle" fill="#f4c776">目标 {line}</text>
    {ticks.map(value => <text key={value} x={x(value)} y="189" textAnchor="middle" fill="#b0bfd4">{value}</text>)}
  </svg>;
}

function searchable(value) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

export default function ProbabilityLab() {
  const [section, setSection] = useState("daily");
  const [saved, setSaved] = useState([]);
  const [storageError, setStorageError] = useState(false);
  const [players, setPlayers] = useState(null);
  const [selectedGame, setSelectedGame] = useState(null);
  const [playerId, setPlayerId] = useState(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    loadReplay("/api/players", controller.signal).then(directory => {
      setPlayers(directory);
      setPlayerId((directory.find(player => player.id === defaultPlayerId) ?? directory[0])?.id ?? null);
    }).catch(reason => {
      if (reason.name !== "AbortError") setError("球员名单暂不可用，请刷新重试。");
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const sync = () => setSection(activeSection());
    sync();
    window.addEventListener("hashchange", sync);
    try {
      const stored = JSON.parse(localStorage.getItem(watchKey) ?? "[]");
      if (Array.isArray(stored)) setSaved([...new Set(stored.filter(Number.isSafeInteger))]);
    } catch {
      setStorageError(true);
    }
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  function navigate(id) {
    setSection(id);
    window.location.hash = id;
  }

  function toggleSaved(id) {
    const next = saved.includes(id) ? saved.filter(player => player !== id) : [...saved, id];
    setSaved(next);
    try {
      localStorage.setItem(watchKey, JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }

  function openGame(game) {
    setSelectedGame(game);
    if (game) navigate("lab");
  }

  function openPlayer(id) {
    setPlayerId(id);
    if (section === "daily" || section === "watchlist") {
      setSelectedGame(null);
      navigate("lab");
    }
  }

  const selected = players?.find(player => player.id === playerId);
  const terms = searchable(query).split(/\s+/);
  const matches = players?.filter(player => {
    const label = searchable(player.name + " " + player.team);
    return terms.every(term => label.includes(term));
  });

  const featured = featuredIds.map(id => players?.find(player => player.id === id)).filter(Boolean);
  const watchlist = players?.filter(player => saved.includes(player.id)) ?? [];
  const showsPicker = ["daily", "lab", "history"].includes(section);
  const visiblePlayers = query.trim() ? matches?.slice(0, 12) : section === "daily" ? featured : [];

  return <div className="shell">
    <header><strong>COURT <span>INTEL</span></strong><small>球员概率引擎</small></header>
    <div className="layout">
      <nav aria-label="网站导航">
        {sections.map(([id, label]) => <a key={id} href={"#" + id}
          aria-current={section === id ? "page" : undefined} onClick={() => setSection(id)}>{label}</a>)}
      </nav>
      <main>
        {section !== "schedule" && <h1 id={section === "accuracy" ? undefined : section}>{sections.find(([id]) => id === section)[1]}</h1>}
        {section === "daily" && <div className="overview-grid">
          <div className="panel"><small>已导入球员</small><strong>{players?.length ?? "—"}</strong></div>
          <div className="panel"><small>预测指标</small><strong>PTS 得分</strong></div>
          <div className="panel"><small>关注球员</small><strong>{saved.length}</strong></div>
        </div>}
        {["daily", "schedule"].includes(section) &&
          <Schedule selectedGame={selectedGame} onSelectGame={openGame} />}
        {section === "lab" && selectedGame && <p>
          赛前场次：{selectedGame.away} @ {selectedGame.home}{" "}
          <button type="button" onClick={() => setSelectedGame(null)}>返回历史回放</button>
        </p>}
        {(showsPicker || section === "watchlist") && error && <p role="alert" className="notice">{error}</p>}
        {showsPicker && !players && !error && <p role="status">正在加载球员名单…</p>}
        {showsPicker && players?.length === 0 && <p role="status">暂无已导入的球员数据。</p>}
        {showsPicker && selected && <section className="panel player-picker">
          <label htmlFor="player-search">搜索球员或球队</label>
          <input id="player-search" type="search" placeholder="例如 Jokic 或 DEN"
            value={query} onChange={event => setQuery(event.target.value)} />
          <p role="status">{query.trim() ? `找到 ${matches.length} 名球员` : section === "daily" ? "常用球员" : `当前球员：${selected.name} · ${selected.team}`}</p>
          {visiblePlayers.length > 0 && <ul aria-label="球员列表">
            {visiblePlayers.map(player => <li key={player.id}>
              <button type="button" onClick={() => openPlayer(player.id)}>{player.name} · {player.team}</button>
            </li>)}
          </ul>}
          {query.trim() && matches.length > 12 && <p>显示前 12 名，请缩小搜索范围。</p>}
          {section === "lab" && <button type="button" aria-pressed={saved.includes(selected.id)}
            onClick={() => toggleSaved(selected.id)}>{saved.includes(selected.id) ? "已关注 · 取消关注" : "关注此球员"}</button>}
        </section>}
        {storageError && ["lab", "watchlist"].includes(section) && <p role="status">浏览器存储不可用，关注列表只保留到本页关闭。</p>}
        {section === "lab" && selected && <PlayerReplay key={(selectedGame?.id ?? "replay") + ":" + selected.id}
          player={selected} selectedGame={selectedGame} />}
        {section === "history" && selected && <PlayerHistory key={selected.id} player={selected} />}
        {section === "accuracy" && <Accuracy />}
        {section === "watchlist" && <section className="panel">
          {watchlist.length === 0 ? <p>关注列表为空。到概率实验室选择球员并点击「关注此球员」。</p>
            : <ul className="schedule-list">{watchlist.map(player => <li key={player.id}>
              <strong>{player.name} · {player.team}</strong>
              <button type="button" onClick={() => openPlayer(player.id)}>查看概率</button>
              <button type="button" onClick={() => toggleSaved(player.id)}>移除关注</button>
            </li>)}</ul>}
        </section>}
      </main>
    </div>
  </div>;
}

function PlayerReplay({ player, selectedGame }) {
  const endpoint = selectedGame
    ? "/api/games/" + selectedGame.id + "/forecasts/" + player.id
    : "/api/replays/" + player.id;
  const [baseline, setBaseline] = useState(null);
  const [replay, setReplay] = useState(null);
  const [line, setLine] = useState(25.5);
  const [minutes, setMinutes] = useState(34);
  const [pace, setPace] = useState(100);
  const [closed, setClosed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    loadReplay(endpoint, controller.signal).then(data => {
      setBaseline(data);
      setReplay(data);
      setMinutes(data.baseline_minutes);
    }).catch(reason => {
      if (reason.name !== "AbortError") {
        const messages = {
          availability_unverified: "尚未核实这名球员在本场比赛的出场状态，暂无赛前概率。",
          questionable: "这名球员本场出场存疑，暂无赛前概率。",
          out: "这名球员已被列为缺阵，暂无赛前概率。",
          pregame_closed: "这场比赛的赛前预测已关闭。",
        };
        setError(messages[reason.detail] ?? (reason.status === 422
          ? "该球员的赛前样本不足，暂无概率估计。"
          : "比赛记录暂不可用，请稍后重试。"));
      }
    });
    return () => controller.abort();
  }, [endpoint]);

  useEffect(() => {
    if (!selectedGame) return;
    const closeAtTipoff = () => {
      if (Date.now() >= Date.parse(selectedGame.tipoff)) setClosed(true);
    };
    closeAtTipoff();
    const timer = setInterval(closeAtTipoff, 1000);
    return () => clearInterval(timer);
  }, [selectedGame]);

  async function applyScenario(event) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const params = new URLSearchParams({ minutes, pace });
      setReplay(await loadReplay(endpoint + "?" + params));
    } catch {
      setError("未能更新模拟，图表仍显示上一次计算的结果。");
    } finally {
      setPending(false);
    }
  }

  function resetScenario() {
    setReplay(baseline);
    setMinutes(baseline.baseline_minutes);
    setPace(100);
    setError("");
  }

  if (closed) return <p role="status">这场比赛的赛前预测已关闭。</p>;

  const chance = predicate => percent.format(replay.distribution.reduce(
    (total, bin) => predicate(bin.points) ? total + bin.probability : total, 0
  ));

  return <>
        {!replay && <h2>{player.name} · {player.team}</h2>}
        {error && <p role="alert" className="notice">{error}</p>}
        {!replay && !error && <p role="status">正在加载 NBA 比赛记录…</p>}
        {replay && <>
          <section className="panel">
            <p className="eyebrow">{replay.mode === "pregame" ? "赛前预测 · 假设球员出场 · PTS" : "历史回放 · PTS"}</p>
            <h2>{replay.player.name}</h2>
            <p>{replay.game.date} · {replay.game.matchup}</p>
            <label htmlFor="line">得分目标线 <strong>{line}</strong></label>
            <input id="line" type="range" min="0" max="80" step="0.5"
              value={line} onChange={event => setLine(Number(event.target.value))} />
            <div className="metrics" aria-live="polite">
              <div><span>超过目标线</span><strong>{chance(points => points > line)}</strong></div>
              <div><span>低于目标线</span><strong>{chance(points => points < line)}</strong></div>
              <div><span>恰好等于</span><strong>{chance(points => points === line)}</strong></div>
            </div>
          </section>
          <section className="panel">
            <h2>得分分布</h2>
            <p>{replay.samples} 场赛前样本 · {replay.scenario.minutes} 分钟 · {replay.scenario.pace}% 相对节奏</p>
            <Distribution bins={replay.distribution} line={line} />
          </section>
          <form className="panel" id="scenario" onSubmit={applyScenario}>
            <h2>情景模拟</h2>
            <label htmlFor="minutes">假设上场时间 <strong>{minutes} 分钟</strong></label>
            <input id="minutes" type="range" min="10" max="48" step="0.1" value={minutes}
              onChange={event => setMinutes(Number(event.target.value))} />
            <label htmlFor="pace">假设相对节奏 <strong>{pace}%</strong></label>
            <input id="pace" type="range" min="85" max="115" value={pace}
              onChange={event => setPace(Number(event.target.value))} />
            <div className="actions">
              <button disabled={pending}>{pending ? "计算中…" : "应用情景"}</button>
              <button type="button" disabled={pending} onClick={resetScenario}>重置</button>
            </div>
          </form>
          <section className="panel" id="source">
            <h2>数据与验证</h2>
            <p>{replay.source} · 模型 {replay.model}</p>
            <p>分布只使用比赛日期之前的记录。</p>
            {replay.mode === "historical_replay"
              ? <p>该场实际得分为 {replay.game.actual_points} 分，供回放对照。</p>
              : <p>预计出场 · 核对时间 <time dateTime={replay.availability.verified_at}>
                  {new Date(replay.availability.verified_at).toLocaleString("zh-CN", { timeZone: "America/Chicago" })} CT
                </time> · <a href={replay.availability.source_url}>查看 NBA 来源</a></p>}
            <p>上场时间和节奏是模拟假设。历史回测见「模型表现」。当前概率尚未校准。</p>
          </section>
        </>}
  </>;
}

async function loadReplay(url, signal) {
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok) {
    const error = new Error("NBA data unavailable");
    error.status = response.status;
    error.detail = (await response.json().catch(() => ({}))).detail;
    throw error;
  }
  return response.json();
}
