"use client";

import { useEffect, useState } from "react";
import { marketChances, marketSlate } from "./market-slate";
import MarketChances from "./market-chances";

const tipoffTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const chipDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", weekday: "short", month: "short", day: "numeric",
});
const teamColors = {
  ATL: "#e03a3e", BOS: "#47a96e", BKN: "#ddd", CHA: "#28bec7", CHI: "#e84b61",
  CLE: "#dc6d8a", DAL: "#64adff", DEN: "#ffc84b", DET: "#f16677", GSW: "#ffca58",
  HOU: "#f15369", IND: "#fbc65a", LAC: "#f35f73", LAL: "#b28aff", MEM: "#7d9ad9",
  MIA: "#f55587", MIL: "#62ae81", MIN: "#80c662", NOP: "#d8b07a", NYK: "#f99047",
  OKC: "#5bc2ff", ORL: "#55aaff", PHI: "#64aaff", PHX: "#c19afa", POR: "#e8576d",
  SAC: "#ad92df", SAS: "#c5cbd4", TOR: "#f95c79", UTA: "#c5adfb", WAS: "#ed6886",
};

function TeamMark({ team }) {
  return <i className="team-mark" style={{ "--team-color": teamColors[team] }} aria-hidden="true" />;
}

function Sparkline({ points }) {
  if (!points || points.length < 2) return null;
  const low = Math.min(...points);
  const range = Math.max(1, Math.max(...points) - low);
  const path = points.map((value, index) => {
    const x = 2 + index * 52 / (points.length - 1);
    const y = 21 - (value - low) * 17 / range;
    return `${x},${y}`;
  }).join(" ");
  const label = `Points in last ${points.length} games: ${points.join(", ")}`;
  return <svg className="sparkline" viewBox="0 0 56 24" role="img" aria-label={label}>
    <title>{label}</title>
    <polyline points={path} />
  </svg>;
}

function shiftDate(day, offset) {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date;
}

function UpcomingGames({ anchor, onSelectDay }) {
  const [days, setDays] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([1, 2, 3, 4, 5].map(async offset => {
      const date = shiftDate(anchor, offset).toISOString().slice(0, 10);
      try {
        const response = await fetch("/api/schedule?" + new URLSearchParams({ day: date }), {
          signal: controller.signal, cache: "no-store",
        });
        if (response.ok) return await response.json();
      } catch {
        // A failed day is distinct from a verified date with no games.
      }
      return { date, synced_at: null, games: [] };
    })).then(results => {
      if (!controller.signal.aborted) setDays(results);
    });
    return () => controller.abort();
  }, [anchor]);

  return <section className="panel" aria-label="Upcoming five days">
    <h2>Next 5 days</h2>
    {!days ? <p role="status">Loading upcoming games…</p> :
      <div className="upcoming-grid">{days.map(day => <section key={day.date}>
        <h3><button type="button" onClick={() => onSelectDay(day.date)}>
          {chipDate.format(new Date(day.date + "T12:00:00Z"))}
        </button></h3>
        {!day.synced_at ? <p>Schedule unavailable.</p> : day.games.length === 0 ? <p>No games.</p> :
          <ul>{day.games.map(game => <li key={game.id}>
            <span>{game.status_text === "NBA Cup · Teams TBD" ? game.status_text : `${game.away} @ ${game.home}`}</span>
            <time dateTime={game.tipoff}>{tipoffTime.format(new Date(game.tipoff))} CT</time>
          </li>)}</ul>}
      </section>)}</div>}
  </section>;
}

function FinalBoxScore({ game }) {
  const [opened, setOpened] = useState(false);
  const [players, setPlayers] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!opened) return;
    const controller = new AbortController();
    fetch(`/api/games/${game.id}/box-score`, { signal: controller.signal, cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error("Box score unavailable");
        return response.json();
      })
      .then(setPlayers)
      .catch(reason => { if (reason.name !== "AbortError") setError(true); });
    return () => controller.abort();
  }, [game.id, opened]);

  return <details className="final-box" onToggle={event => {
    if (event.currentTarget.open && !opened) setOpened(true);
  }}>
    <summary>Player box score</summary>
    {error ? <p role="alert">Could not load the box score.</p>
      : players === null ? <p role="status">Loading box score…</p>
      : players.length === 0 ? <p>Player stats have not been synced yet.</p>
      : [game.away, game.home].map(team => {
        const roster = players.filter(player => player.team === team);
        return <div className="box-table" key={team}>
          <table>
            <caption>{team} player stats</caption>
            <thead><tr>{["Player", "MIN", "PTS", "REB", "AST", "PRA"].map(label =>
              <th scope="col" key={label}>{label}</th>)}</tr></thead>
            <tbody>{roster.map(player => <tr key={player.id}>
              <th scope="row">{player.name}</th>
              <td>{player.minutes.toFixed(1)}</td><td>{player.points}</td>
              <td>{player.rebounds ?? "—"}</td><td>{player.assists ?? "—"}</td><td>{player.pra ?? "—"}</td>
            </tr>)}</tbody>
          </table>
          {roster.length === 0 && <p>Team stats have not been synced yet.</p>}
        </div>;
      })}
  </details>;
}

export default function Schedule({ players, onSelectPlayer, heading, onOpenLab }) {
  const [day, setDay] = useState("");
  const [anchor, setAnchor] = useState("");
  const [slate, setSlate] = useState(null);
  const [form, setForm] = useState({});
  const [probabilities, setProbabilities] = useState(null);
  const [now, setNow] = useState(0);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const params = day ? "?" + new URLSearchParams({ day }) : "";
    fetch("/api/schedule" + params, { signal: controller.signal, cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error("Schedule unavailable");
        return response.json();
      })
      .then(data => {
        setSlate(data);
        if (!day) setAnchor(data.date);
      })
      .catch(reason => {
        if (reason.name !== "AbortError") setError(true);
      });
    return () => controller.abort();
  }, [day]);

  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = setInterval(update, 15000);
    return () => clearInterval(timer);
  }, []);

  const groups = (slate?.games ?? []).map(game => {
    const entries = game.status_code !== 3 && slate.date === marketSlate.date ? marketSlate.games[game.away + "@" + game.home] ?? [] : [];
    const rows = entries.flatMap(([name, lines]) => {
      const player = players?.find(item => item.name === name &&
        (item.team === game.away || item.team === game.home));
      return player ? [{ player, lines }] : [];
    });
    return { game, rows, hasEntries: entries.length > 0 };
  });
  const listed = groups.flatMap(group => group.rows);
  const formQuery = new URLSearchParams();
  if (listed.length) {
    formQuery.set("before", slate.date);
    for (const { player } of listed) formQuery.append("ids", player.id);
  }
  const formKey = formQuery.toString();

  useEffect(() => {
    if (!formKey) return;
    const controller = new AbortController();
    fetch("/api/form?" + formKey, { signal: controller.signal, cache: "no-store" })
      .then(response => response.ok ? response.json() : {})
      .then(setForm)
      .catch(() => {});
    return () => controller.abort();
  }, [formKey]);

  const probabilityKey = formKey ? formKey.replace(/^before=/, "day=") : "";
  useEffect(() => {
    if (!probabilityKey) return;
    const controller = new AbortController();
    fetch("/api/board-probabilities?" + probabilityKey, { signal: controller.signal, cache: "no-store" })
      .then(response => response.ok ? response.json() : {})
      .then(setProbabilities)
      .catch(error => { if (error.name !== "AbortError") setProbabilities({}); });
    return () => controller.abort();
  }, [probabilityKey]);

  function selectDay(requested) {
    if (requested === (day || slate?.date)) return;
    setSlate(null);
    setForm({});
    setProbabilities(null);
    setError(false);
    setDay(requested);
  }

  const dates = anchor ? [-2, -1, 0, 1, 2, 3, 4, 5].map(offset => {
    const stamp = shiftDate(anchor, offset);
    return { value: stamp.toISOString().slice(0, 10), label: offset === 0 ? "Today" : chipDate.format(stamp), full: chipDate.format(stamp) };
  }) : [];
  const kpis = [
    ["Games", slate?.synced_at ? groups.length : "—"],
    ["Listed players", players && slate?.synced_at ? listed.length : "—"],
    ["Published lines", players && slate?.synced_at ? listed.reduce((total, row) => total + Object.keys(row.lines).length, 0) : "—"],
  ];

  return <section id="schedule">
    <div className="slate-toolbar">
      <h1>{heading}</h1>
      <div className="date-pills" role="group" aria-label="Game dates (Central Time)">
        {dates.map(({ value, label, full }) => <button key={value} type="button"
          aria-label={label === "Today" ? "Today, " + full : full}
          aria-pressed={(day || slate?.date || anchor) === value}
          onClick={() => selectDay(value)}>{label}</button>)}
      </div>
      <a className="primary-cta" href="#lab" onClick={event => { event.preventDefault(); onOpenLab(); }}>Open Probability Lab</a>
    </div>
    <dl className="slate-kpis">{kpis.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {error && <p role="alert">Could not load the schedule. Try again shortly.</p>}
    {!slate && !error && <p role="status">Loading schedule…</p>}
    {slate && <>
      {slate.synced_at === null ? <p role="status">The schedule for this date has not been synced.</p>
        : groups.length === 0 ? <p role="status">The NBA lists no games for this date.</p>
        : <ul className="schedule-list slate-grid">
          {groups.map(({ game, rows, hasEntries }) => <li key={game.id}>
            <div className="game-meta"><time dateTime={game.tipoff}>{tipoffTime.format(new Date(game.tipoff))} CT</time>
              <span className="data-pill">{game.status_code === 1 && /\d.* ET$/.test(game.status_text) ? "Scheduled" : game.status_text}</span></div>
            <strong className="game-teams"><TeamMark team={game.away} />{game.away}<small>@</small><TeamMark team={game.home} />{game.home}</strong>
            {game.status_code === 3 ? <>
              <p className="final-score">{game.away_score != null && game.home_score != null
                ? <>{game.away} {game.away_score} <span>–</span> {game.home_score} {game.home}</>
                : "Final score has not been synced yet."}</p>
              <FinalBoxScore game={game} />
            </> : players == null && hasEntries ? <p>Loading player data…</p>
              : rows.length > 0 ? <ul className="market-players" aria-label={game.away + " at " + game.home + " players"}>
                {rows.map(({ player, lines }) => {
                  const pregame = game.status_code === 1 && now < Date.parse(game.tipoff);
                  const projection = pregame ? probabilities?.[game.id + ":" + player.id] : null;
                  return <li key={player.id}>
                    <button type="button" className="market-player"
                      onClick={() => onSelectPlayer({ ...game, slateDate: slate.date, projection }, player.id, lines)}>
                      <strong><TeamMark team={player.team} />{player.name}</strong>
                      <Sparkline points={form[player.id]} />
                      <span className="market-lines">
                        {Object.entries(lines).map(([code, line]) => {
                          const chances = marketChances(projection?.distributions[code], line);
                          return <span className="market-line" key={code}>
                            <span className="data-pill">{code} {line}</span>
                            {chances && <MarketChances chances={chances} />}
                          </span>;
                        })}
                      </span>
                      <small className="market-status">{!pregame ? "Pregame closed"
                        : projection?.status === "Out" || projection?.status === "Doubtful" ? projection.status
                        : projection && Object.keys(projection.distributions).length
                          ? "If active · " + projection.status
                          : probabilities === null ? "Loading model…" : "Model unavailable"}</small>
                    </button>
                  </li>;
                })}
              </ul> : <p>No verified market snapshot for this matchup.</p>}
          </li>)}
        </ul>}
      <p className="schedule-sources"><a href={"https://www.nba.com/games?date=" + slate.date}>NBA schedule</a>
        {slate.date === marketSlate.date && <> · <a href={marketSlate.url}>{marketSlate.source} snapshot</a> · UP/DOWN are model estimates if the player appears · Sparklines show recent points</>}
      </p>
    </>}
    {heading === "Matchups" && anchor && <UpcomingGames key={anchor} anchor={anchor} onSelectDay={selectDay} />}
  </section>;
}
