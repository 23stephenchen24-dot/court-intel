"use client";

import { Skeleton, Icon } from "./ui";

import { useEffect, useState } from "react";
import Schedule from "./schedule";
import Accuracy from "./accuracy";
import PlayerHistory from "./history";
import { metrics } from "./metrics";
import { marketChances, marketThreshold } from "./market-slate";

const defaultPlayerId = 201939;
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });

const sections = [
  ["daily", "Daily Forecasts"], ["lab", "Probability Lab"], ["schedule", "Matchups"],
  ["history", "Player History"], ["accuracy", "Model Accuracy"], ["watchlist", "Watchlist"],
];
const watchKey = "court-intel-watchlist";

function activeSection() {
  const hash = window.location.hash.slice(1);
  if (hash === "scenario" || hash === "source") return "lab";
  return sections.some(([id]) => id === hash) ? hash : "daily";
}

function Distribution({ bins, line, label }) {
  const ceiling = Math.max(line + 2, ...bins.map(bin => bin.points + 2));
  const peak = Math.max(...bins.map(bin => bin.probability));
  const x = points => 28 + 580 * points / ceiling;
  const width = Math.max(2, 460 / ceiling);
  const ticks = Array.from({ length: 5 }, (_, index) => Math.round(index * ceiling / 4));

  return <svg viewBox="0 0 640 200" role="img" aria-label={label + " distribution with highlighted bars above the target"}>
    <line x1="28" y1="168" x2="608" y2="168" stroke="#545754" />
    {bins.map(bin => {
      const height = 125 * bin.probability / peak;
      return <rect key={bin.points} x={x(bin.points) - width / 2} y={168 - height}
        width={width} height={height} rx="2" fill={bin.points > line ? "#ccff33" : "#686c66"}>
        <title>{bin.points} · {percent.format(bin.probability)}</title>
      </rect>;
    })}
    <line x1={x(line)} x2={x(line)} y1="24" y2="168" stroke="#f5f5f5" strokeDasharray="5 4" />
    <text x={x(line)} y="16" textAnchor="middle" fill="#f5f5f5">Target {line}</text>
    {ticks.map(value => <text key={value} x={x(value)} y="189" textAnchor="middle" fill="#b0bfd4">{value}</text>)}
  </svg>;
}

function searchable(value) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

export default function ProbabilityLab() {
  const [menu, setMenu] = useState(false);
  const [section, setSection] = useState("daily");
  const [saved, setSaved] = useState([]);
  const [storageError, setStorageError] = useState(false);
  const [players, setPlayers] = useState(null);
  const [metric, setMetric] = useState("PTS");
  const [selectedGame, setSelectedGame] = useState(null);
  const [gamePlayerId, setGamePlayerId] = useState(null);
  const [marketLines, setMarketLines] = useState(null);
  const [playerId, setPlayerId] = useState(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    loadReplay("/api/players", controller.signal).then(directory => {
      setPlayers(directory);
      setPlayerId((directory.find(player => player.id === defaultPlayerId) ?? directory[0])?.id ?? null);
    }).catch(reason => {
      if (reason.name !== "AbortError") setError("The player directory is temporarily unavailable. Refresh to try again.");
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

  function openGamePlayer(game, id, lines, stat = Object.keys(lines)[0]) {
    setSelectedGame(game);
    setGamePlayerId(id);
    setMarketLines(lines);
    setMetric(stat);
    navigate("lab");
  }

  function openPlayer(id) {
    setPlayerId(id);
    if (section === "watchlist") {
      setSelectedGame(null);
      navigate("lab");
    }
  }

  const matchup = section === "lab" ? selectedGame : null;
  const eligiblePlayers = (players ?? []).filter(player =>
    !matchup || player.team === matchup.away || player.team === matchup.home);
  const selected = eligiblePlayers.find(player => player.id === (matchup ? gamePlayerId : playerId));
  const terms = searchable(query).split(/\s+/);
  const matches = eligiblePlayers.filter(player => {
    const label = searchable(player.name + " " + player.team);
    return terms.every(term => label.includes(term));
  });

  const watchlist = players?.filter(player => saved.includes(player.id)) ?? [];
  const showsPicker = section === "history" || (section === "lab" && !matchup);
  const visiblePlayers = query.trim() ? matches.slice(0, 12) : [];

  return <div className="shell">
    <header className="top">
      <a href="#daily" className="brand" onClick={() => setMenu(false)}>
        <svg viewBox="0 0 40 40" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.3">
          <circle cx="20" cy="20" r="18" />
          <path d="M20 2v36M2 20h36M8 6q14 14 0 28M32 6q-14 14 0 28" />
        </svg>
        COURT INTEL
      </a>
      <nav aria-label="Site navigation" className={menu ? "expanded" : ""}>
        {sections.map(([id, label]) => <a key={id} href={"#" + id}
          aria-current={section === id ? "page" : undefined}
          onClick={() => { setMenu(false); setSection(id); }}>{label}</a>)}
      </nav>
      <button className="plain search" aria-label="Search players" onClick={() => {
        setMenu(false);
        setSelectedGame(null);
        setQuery("");
        navigate("lab");
        requestAnimationFrame(() => document.getElementById("player-search")?.focus());
      }}><Icon name="search" /></button>
      <button className="plain menu" aria-label="Navigation menu" aria-expanded={menu}
        onClick={() => setMenu(!menu)}><Icon name={menu ? "close" : "menu"} /></button>
    </header>
    <div className="layout">
      <main>
        {["daily", "schedule"].includes(section)
          ? <Schedule key={section} players={players} saved={saved} toggleSaved={toggleSaved} playerError={error} onSelectPlayer={openGamePlayer}
              heading={section === "daily" ? "Daily Forecasts" : "Matchups"}
              onOpenLab={() => { setSelectedGame(null); navigate("lab"); }} />
          : <h1 id={section === "accuracy" ? undefined : section}>{sections.find(([id]) => id === section)[1]}</h1>}
        {section === "lab" && selectedGame && <p>
          Pregame matchup: {selectedGame.away} @ {selectedGame.home}{" "}
          <button type="button" onClick={() => navigate("schedule")}>Back to matchups</button>
        </p>}
        {(showsPicker || section === "watchlist") && error && <p role="alert" className="notice">{error}</p>}
        {showsPicker && !players && !error && <Skeleton label="Loading players…" />}
        {showsPicker && players?.length === 0 && <p role="status">No player data is available.</p>}
        {showsPicker && players?.length > 0 && <section className="panel player-picker">
          <label htmlFor="player-search">Search by player or team</label>
          <input id="player-search" type="search" placeholder="e.g. Jokic or DEN"
            value={query} onChange={event => setQuery(event.target.value)} />
          <p role="status">{query.trim() ? `${matches.length} matching players`
            : `Selected player: ${selected?.name ?? "None"}`}</p>
          {visiblePlayers.length > 0 && <ul aria-label="Player list" className={matchup ? "matchup-players" : undefined}>
            {visiblePlayers.map(player => <li key={player.id}>
              <button type="button" onClick={() => openPlayer(player.id)}>{player.name} · {player.team}</button>
            </li>)}
          </ul>}
          {query.trim() && matches.length > 12 && <p>Showing the first 12 matches. Narrow your search for more specific results.</p>}
          {section === "lab" && selected && <button type="button" aria-pressed={saved.includes(selected.id)}
            onClick={() => toggleSaved(selected.id)}>{saved.includes(selected.id) ? "Remove from watchlist" : "Add to watchlist"}</button>}
        </section>}
        {storageError && <p role="status">Browser storage is unavailable. Your watchlist will last until you close this page.</p>}
        {["lab", "history"].includes(section) && <div className="metric-switcher" role="group" aria-label="Player statistic">
          {Object.entries(metrics).map(([code, definition]) => <button type="button" key={code}
            aria-pressed={metric === code} title={definition.label} onClick={() => setMetric(code)}>{code}</button>)}
        </div>}
        {section === "lab" && selected && <PlayerReplay key={(selectedGame?.id ?? "replay") + ":" + selected.id + ":" + metric}
          player={selected} selectedGame={selectedGame} metric={metric} marketLine={matchup ? marketLines?.[metric] : undefined} />}
        {section === "history" && selected && <PlayerHistory key={selected.id + ":" + metric} player={selected} metric={metric} />}
        {section === "accuracy" && <Accuracy />}
        {section === "watchlist" && !players && !error && <Skeleton label="Loading watchlist" />}
        {section === "watchlist" && players && <section className="panel">
          {watchlist.length === 0 ? <p>Your watchlist is empty. Add a player from the Probability Lab.</p>
            : <ul className="schedule-list">{watchlist.map(player => <li key={player.id}>
              <strong>{player.name} · {player.team}</strong>
              <button type="button" onClick={() => openPlayer(player.id)}>View probabilities</button>
              <button type="button" onClick={() => toggleSaved(player.id)}>Remove</button>
            </li>)}</ul>}
        </section>}
      </main>
    </div>
  </div>;
}

function ProbabilityMethod({ samples, decay, line, marketLine, scenario }) {
  return <details className="probability-method">
    <summary>How this percentage is calculated</summary>
    <ol>
      <li>Use {samples} actual player games from before the selected matchup.</li>
      <li>Count the most recent game with weight 1. Each older game gets {percent.format(decay)}{" "}
        of the previous game’s weight.</li>
      {scenario && <li>For a what-if scenario, first scale each result by the selected minutes
        and pace relative to the baseline, then round to a whole number.</li>}
      <li>{marketLine?.endsWith("+")
        ? `A published line of ${marketLine} means at least ${Number(marketLine.slice(0, -1))}. The equivalent threshold is ${line}.`
        : `UP counts results above ${line}. DOWN counts results below it. An exact match is a push.`}</li>
      <li>Divide the weight of the qualifying games by the total weight, then multiply by 100.
        DOWN and PUSH are calculated the same way for their respective outcomes.</li>
    </ol>
    <p>These estimates assume the player appears. The model uses prior game logs,
      with no opponent-defense adjustment or probability calibration.</p>
  </details>;
}

function PlayerReplay({ player, selectedGame, metric, marketLine }) {
  const definition = metrics[metric];
  const endpoint = selectedGame
    ? "/api/games/" + selectedGame.id + "/forecasts/" + player.id
    : "/api/replays/" + player.id;
  const [projection, setProjection] = useState(selectedGame?.projection ?? null);
  const [baseline, setBaseline] = useState(null);
  const [replay, setReplay] = useState(null);
  const [line, setLine] = useState(marketLine ? marketThreshold(marketLine) : definition.line);
  const [minutes, setMinutes] = useState(34);
  const [pace, setPace] = useState(100);
  const [closed, setClosed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    loadReplay(endpoint + "?" + new URLSearchParams({ metric }), controller.signal).then(data => {
      setBaseline(data);
      setReplay(data);
      setMinutes(data.baseline_minutes);
    }).catch(reason => {
      if (reason.name !== "AbortError") {
        const messages = {
          availability_unverified: "This player’s availability is unverified for this game. No pregame forecast is available.",
          questionable: "This player is questionable. No pregame forecast is available.",
          out: "This player is listed as out. No pregame forecast is available.",
          pregame_closed: "Pregame forecasting is closed for this matchup.",
        };
        if (reason.detail?.source_url) {
          setError(reason.detail);
          return;
        }
        setError(messages[reason.detail] ?? (reason.status === 422
          ? "This player has too few prior games for a forecast."
          : "Game logs are temporarily unavailable. Try again shortly."));
      }
    });
    return () => controller.abort();
  }, [endpoint, metric]);

  useEffect(() => {
    if (!selectedGame) return;
    const closeAtTipoff = () => {
      if (Date.now() >= Date.parse(selectedGame.tipoff)) setClosed(true);
    };
    closeAtTipoff();
    const timer = setInterval(closeAtTipoff, 1000);
    return () => clearInterval(timer);
  }, [selectedGame]);

  useEffect(() => {
    if (!selectedGame || selectedGame.projection) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ day: selectedGame.slateDate, ids: player.id });
    loadReplay("/api/board-probabilities?" + params, controller.signal)
      .then(data => setProjection(data[selectedGame.id + ":" + player.id] ?? null))
      .catch(() => {});
    return () => controller.abort();
  }, [player.id, selectedGame]);

  async function applyScenario(event) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const params = new URLSearchParams({ minutes, pace, metric });
      setReplay(await loadReplay(endpoint + "?" + params));
    } catch {
      setError("Could not update the scenario. The chart still shows the previous result.");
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

  if (closed) return <>
    <h2>{player.name} · {player.team}</h2>
    {marketLine && <p>Published line <strong>{metric} {marketLine}</strong> · DraftKings Network snapshot</p>}
    <p role="status">Pregame forecasting is closed for this matchup.</p>
    <PlayerHistory player={player} metric={metric} before={selectedGame.slateDate} threshold={line} />
  </>;

  const publishedThreshold = marketLine ? marketThreshold(marketLine) : null;
  const conditional = !replay ? marketChances(projection?.distributions[metric], String(line)) : null;

  const chance = predicate => percent.format(replay.distribution.reduce(
    (total, bin) => predicate(bin.points) ? total + bin.probability : total, 0
  ));

  return <>
        {!replay && <h2>{player.name} · {player.team}</h2>}
        {marketLine && <p>Published line <strong>{metric} {marketLine}</strong> · DraftKings Network snapshot</p>}
        {error && <p role="alert" className="notice">{typeof error === "string" ? error : <>
          Official NBA status: <strong>{error.status}</strong>. No pregame forecast is available.{" "}
          <a href={error.source_url}>View NBA report</a> ·{" "}
          <time dateTime={error.verified_at}>{new Date(error.verified_at).toLocaleString("en-US", { timeZone: "America/Chicago" })} CT</time>
        </>}</p>}
        {conditional && <section className="panel forecast-card">
          <p className="eyebrow">Model scenario · If active</p>
          <h2>{definition.label}</h2>
          {publishedThreshold !== line && <p>Custom threshold · {metric} {line}</p>}
          <label htmlFor="scenario-line">{definition.label} threshold <strong>{line}</strong></label>
          <input id="scenario-line" type="range" min="0" max={definition.max} step="0.5"
            value={line} onChange={event => setLine(Number(event.target.value))} />
          <div className="metrics" aria-label="Published-line probabilities">
            <div><span>UP</span><strong>{percent.format(conditional.up)}</strong></div>
            <div><span>DOWN</span><strong>{percent.format(conditional.down)}</strong></div>
            <div><span>PUSH</span><strong>{percent.format(conditional.push)}</strong></div>
          </div>
          <ProbabilityMethod samples={projection.sample_counts[metric]}
            decay={projection.recency_decay} line={line}
            marketLine={publishedThreshold === line ? marketLine : undefined} />
        </section>}
        {!replay && !error && <Skeleton label="Loading NBA game logs…" />}
        {replay && <>
          <section className="panel forecast-card">
            <p className="eyebrow">{replay.mode === "pregame" ? "Pregame · If the player appears" : "Historical replay"} · {metric}</p>
            <h2>{replay.player.name}</h2>
            <p>{replay.game.date} · {replay.game.matchup}</p>
            {selectedGame && publishedThreshold !== line && <p>Custom threshold · {metric} {line}</p>}
            <label htmlFor="line">{definition.label} threshold
              <input aria-label="Threshold value" type="number" min="0" max={definition.max} step="0.5" value={line}
                onChange={event => setLine(Math.max(0, Math.min(definition.max, Number(event.target.value))))} /></label>
            <input id="line" type="range" min="0" max={definition.max} step="0.5"
              value={line} onChange={event => setLine(Number(event.target.value))} />
            <div className="metrics" aria-live="polite">
              <div><span>UP · Above threshold</span><strong>{chance(points => points > line)}</strong></div>
              <div><span>DOWN · Below threshold</span><strong>{chance(points => points < line)}</strong></div>
              <div><span>PUSH · Exactly equal</span><strong>{chance(points => points === line)}</strong></div>
            </div>
            <ProbabilityMethod samples={replay.samples} decay={replay.recency_decay} line={line}
              marketLine={marketLine && line === marketThreshold(marketLine) ? marketLine : undefined}
              scenario={replay.scenario.minutes !== replay.baseline_minutes || replay.scenario.pace !== 100} />
          </section>
          <section className="panel">
            <h2>{definition.label} distribution</h2>
            <p>{replay.samples} prior games · {replay.scenario.minutes} min · {replay.scenario.pace}% relative pace</p>
            <Distribution bins={replay.distribution} line={line} label={definition.label} />
          </section>
          <form className="panel" id="scenario" onSubmit={applyScenario}>
            <h2>What-if simulator</h2>
            <label htmlFor="minutes">Assumed minutes <strong>{minutes} min</strong></label>
            <input id="minutes" type="range" min="10" max="48" step="0.1" value={minutes}
              onChange={event => setMinutes(Number(event.target.value))} />
            <label htmlFor="pace">Assumed pace <strong>{pace}%</strong></label>
            <input id="pace" type="range" min="85" max="115" value={pace}
              onChange={event => setPace(Number(event.target.value))} />
            <div className="actions">
              <button disabled={pending}>{pending ? "Calculating…" : "Apply scenario"}</button>
              <button type="button" disabled={pending} onClick={resetScenario}>Reset</button>
            </div>
          </form>
          <section className="panel" id="source">
            <h2>Data and validation</h2>
            <p>{replay.source} · Model {replay.model}</p>
            <p>The distribution uses games played before the selected date.</p>
            {replay.mode === "historical_replay"
              ? <p>Actual result: {replay.game.actual_value ?? "Unavailable"} ({metric}).</p>
              : <p>{replay.availability.status} · Source timestamp <time dateTime={replay.availability.verified_at}>
                  {new Date(replay.availability.verified_at).toLocaleString("en-US", { timeZone: "America/Chicago" })} CT
                </time> · <a href={replay.availability.source_url}>View NBA source</a></p>}
            <p>Minutes and pace are scenario assumptions. See Model Accuracy for the backtest. These probabilities are uncalibrated.</p>
          </section>
        </>}
        <PlayerHistory key={replay?.game.date ?? selectedGame?.slateDate ?? "recent"}
          player={player} metric={metric} before={replay?.game.date ?? selectedGame?.slateDate}
          threshold={replay || conditional || marketLine ? line : undefined} />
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
