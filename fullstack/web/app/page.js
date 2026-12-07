"use client";

import { useEffect, useState } from "react";
import Schedule from "./schedule";
import Accuracy from "./accuracy";
import PlayerHistory from "./history";
import { metrics } from "./metrics";

const defaultPlayerId = 201939;
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });

const sections = [
  ["daily", "Daily Forecasts"], ["lab", "Probability Lab"], ["schedule", "Matchups"],
  ["history", "Player History"], ["accuracy", "Model Accuracy"], ["watchlist", "Watchlist"],
];
const featuredIds = [201939, 203999, 1629029, 1641705, 1630162, 1628983];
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
    <line x1="28" y1="168" x2="608" y2="168" stroke="#45566e" />
    {bins.map(bin => {
      const height = 125 * bin.probability / peak;
      return <rect key={bin.points} x={x(bin.points) - width / 2} y={168 - height}
        width={width} height={height} rx="2" fill={bin.points > line ? "#d6fd70" : "#aa8cf0"}>
        <title>{bin.points} · {percent.format(bin.probability)}</title>
      </rect>;
    })}
    <line x1={x(line)} x2={x(line)} y1="24" y2="168" stroke="#f4c776" strokeDasharray="5 4" />
    <text x={x(line)} y="16" textAnchor="middle" fill="#f4c776">Target {line}</text>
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
  const [metric, setMetric] = useState("PTS");
  const [selectedGame, setSelectedGame] = useState(null);
  const [gamePlayerId, setGamePlayerId] = useState(null);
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

  function openGame(game) {
    setSelectedGame(game);
    setGamePlayerId(null);
    setQuery("");
    if (game) navigate("lab");
  }

  function openPlayer(id) {
    if (matchup) {
      setGamePlayerId(id);
      return;
    }
    setPlayerId(id);
    if (section === "daily" || section === "watchlist") {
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

  const featured = featuredIds.map(id => players?.find(player => player.id === id)).filter(Boolean);
  const watchlist = players?.filter(player => saved.includes(player.id)) ?? [];
  const showsPicker = ["daily", "lab", "history"].includes(section);
  const visiblePlayers = matchup ? matches : query.trim() ? matches.slice(0, 12) : section === "daily" ? featured : [];

  return <div className="shell">
    <header><strong>COURT<span>INTEL</span></strong><small>NBA PLAYER ANALYTICS</small></header>
    <div className="layout">
      <nav aria-label="Site navigation">
        {sections.map(([id, label]) => <a key={id} href={"#" + id}
          aria-current={section === id ? "page" : undefined} onClick={() => setSection(id)}>{label}</a>)}
      </nav>
      <main>
        {section === "daily" ? <section className="slate-intro" id="daily">
          <div><p className="eyebrow">Court Intel / NBA</p>
            <h1>Game day<span>.</span></h1>
            <p>Browse the slate, check player form, and explore the numbers behind each forecast.</p>
          </div>
          <a href="#lab" onClick={() => setSection("lab")}>Open Probability Lab</a>
        </section> : section !== "schedule" &&
          <h1 id={section === "accuracy" ? undefined : section}>{sections.find(([id]) => id === section)[1]}</h1>}
        {["daily", "schedule"].includes(section) &&
          <Schedule selectedGame={selectedGame} onSelectGame={openGame} />}
        {section === "lab" && selectedGame && <p>
          Pregame matchup: {selectedGame.away} @ {selectedGame.home}{" "}
          <button type="button" onClick={() => openGame(null)}>Back to historical replay</button>
        </p>}
        {(showsPicker || section === "watchlist") && error && <p role="alert" className="notice">{error}</p>}
        {showsPicker && !players && !error && <p role="status">Loading players…</p>}
        {showsPicker && players?.length === 0 && <p role="status">No player data is available.</p>}
        {showsPicker && players?.length > 0 && <section className="panel player-picker">
          {section === "daily" && <h2>Find a player</h2>}
          <label htmlFor="player-search">Search by player or team</label>
          <input id="player-search" type="search" placeholder={matchup ? `Player name, ${matchup.away}, or ${matchup.home}` : "e.g. Jokic or DEN"}
            value={query} onChange={event => setQuery(event.target.value)} />
          {matchup && <p>Teams are based on each player’s latest game log. Pregame forecasts require verified availability.</p>}
          <p role="status">{matchup
            ? selected ? `Selected player: ${selected.name} · ${selected.team}` : "Choose a player from either team."
            : query.trim() ? `${matches.length} matching players` : section === "daily" ? "Featured players" : `Selected player: ${selected?.name ?? "None"}`}</p>
          {matchup && matches.length === 0 && <p>No matching players from either team.</p>}
          {visiblePlayers.length > 0 && <ul aria-label="Player list" className={matchup ? "matchup-players" : undefined}>
            {visiblePlayers.map(player => <li key={player.id}>
              <button type="button" aria-pressed={matchup ? player.id === gamePlayerId : undefined} onClick={() => openPlayer(player.id)}>{player.name} · {player.team}</button>
            </li>)}
          </ul>}
          {!matchup && query.trim() && matches.length > 12 && <p>Showing the first 12 matches. Narrow your search for more specific results.</p>}
          {section === "lab" && selected && <button type="button" aria-pressed={saved.includes(selected.id)}
            onClick={() => toggleSaved(selected.id)}>{saved.includes(selected.id) ? "Remove from watchlist" : "Add to watchlist"}</button>}
        </section>}
        {storageError && ["lab", "watchlist"].includes(section) && <p role="status">Browser storage is unavailable. Your watchlist will last until you close this page.</p>}
        {["lab", "history"].includes(section) && <div className="metric-switcher" role="group" aria-label="Player statistic">
          {Object.entries(metrics).map(([code, definition]) => <button type="button" key={code}
            aria-pressed={metric === code} title={definition.label} onClick={() => setMetric(code)}>{code}</button>)}
        </div>}
        {section === "lab" && selected && <PlayerReplay key={(selectedGame?.id ?? "replay") + ":" + selected.id + ":" + metric}
          player={selected} selectedGame={selectedGame} metric={metric} />}
        {section === "history" && selected && <PlayerHistory key={selected.id + ":" + metric} player={selected} metric={metric} />}
        {section === "accuracy" && <Accuracy />}
        {section === "watchlist" && <section className="panel">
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

function PlayerReplay({ player, selectedGame, metric }) {
  const definition = metrics[metric];
  const endpoint = selectedGame
    ? "/api/games/" + selectedGame.id + "/forecasts/" + player.id
    : "/api/replays/" + player.id;
  const [baseline, setBaseline] = useState(null);
  const [replay, setReplay] = useState(null);
  const [line, setLine] = useState(definition.line);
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

  if (closed) return <p role="status">Pregame forecasting is closed for this matchup.</p>;

  const chance = predicate => percent.format(replay.distribution.reduce(
    (total, bin) => predicate(bin.points) ? total + bin.probability : total, 0
  ));

  return <>
        {!replay && <h2>{player.name} · {player.team}</h2>}
        {error && <p role="alert" className="notice">{typeof error === "string" ? error : <>
          Official NBA status: <strong>{error.status}</strong>. No pregame forecast is available.{" "}
          <a href={error.source_url}>View NBA report</a> ·{" "}
          <time dateTime={error.verified_at}>{new Date(error.verified_at).toLocaleString("en-US", { timeZone: "America/Chicago" })} CT</time>
        </>}</p>}
        {!replay && !error && <p role="status">Loading NBA game logs…</p>}
        {replay && <>
          <section className="panel forecast-card">
            <p className="eyebrow">{replay.mode === "pregame" ? "Pregame · If the player appears" : "Historical replay"} · {metric}</p>
            <h2>{replay.player.name}</h2>
            <p>{replay.game.date} · {replay.game.matchup}</p>
            <label htmlFor="line">{definition.label} threshold
              <input aria-label="Threshold value" type="number" min="0" max={definition.max} step="0.5" value={line}
                onChange={event => setLine(Math.max(0, Math.min(definition.max, Number(event.target.value))))} /></label>
            <input id="line" type="range" min="0" max={definition.max} step="0.5"
              value={line} onChange={event => setLine(Number(event.target.value))} />
            <div className="metrics" aria-live="polite">
              <div><span>Above threshold</span><strong>{chance(points => points > line)}</strong></div>
              <div><span>Below threshold</span><strong>{chance(points => points < line)}</strong></div>
              <div><span>Exactly equal</span><strong>{chance(points => points === line)}</strong></div>
            </div>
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
          threshold={replay ? line : undefined} />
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
