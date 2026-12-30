"use client";

import { useEffect, useState } from "react";
import { marketChances, marketSlate, marketThreshold } from "./market-slate";
import { metrics } from "./metrics";
import { Icon, Skeleton } from "./ui";

const time = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" });
const dateLabel = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric" });
const aliases = { GSW: "gs", NOP: "no", NYK: "ny", SAS: "sa", UTA: "utah", WSH: "wsh", WAS: "wsh" };
const pageSize = 10;

async function read(url, signal) {
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]), cache: "no-store" });
  if (!response.ok) throw new Error("Data unavailable");
  return response.json();
}

function Recent({ row, metric, date }) {
  const [games, setGames] = useState(null);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ before: date, metric });
    read("/api/players/" + row.player.id + "/history?" + params, controller.signal)
      .then(data => setGames(data.reverse()))
      .catch(() => { if (!controller.signal.aborted) setGames(false); });
    return () => controller.abort();
  }, [date, metric, row.player.id, attempt]);
  if (games === false) return <><td>—</td><td><button onClick={() => { setGames(null); retry(attempt + 1); }}>Retry history</button></td></>;
  if (!games) return <><td>—</td><td><i className="pulse" /></td></>;
  if (!games.length) return <><td>—</td><td>No history</td></>;
  const values = games.map(game => game.value);
  const max = Math.max(1, ...values);
  return <>
    <td>{(values.reduce((a, b) => a + b, 0) / games.length).toFixed(1)}</td>
    <td><div className="bars" role="img" aria-label={"Recent " + metric + ": " + values.join(", ")}>
      {games.map(game => <i key={game.id} title={game.date + " · " + game.matchup + " · " + game.value}
        className={game.value > row.line ? "above" : ""} style={{ height: game.value / max * 100 + "%" }} />)}
    </div></td>
  </>;
}

function Logo({ team }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className="team-code">{team}</span>;
  return <img alt={team} width="44" height="44" onError={() => setFailed(true)}
    src={"https://a.espncdn.com/i/teamlogos/nba/500/" + (aliases[team] ?? team.toLowerCase()) + ".png"} />;
}

export default function Forecasts({ slate, players, saved, toggleSaved, playerError, onOpenLab,
  onSelectPlayer, error, dates, day, selectDay, now, onRetry }) {
  const [metric, setMetric] = useState("PTS");
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState({ key: "mean", direction: -1 });
  const [page, setPage] = useState(0);
  const [board, setBoard] = useState(null);
  const [attempt, retry] = useState(0);
  const upcoming = slate?.games.filter(game => game.status_code === 1 && Date.parse(game.tipoff) > now) ?? [];
  const teams = new Set(upcoming.flatMap(game => [game.home, game.away]));
  const roster = players?.filter(player => teams.has(player.team)) ?? [];
  const ids = roster.map(player => player.id).join(",");
  const date = slate?.date ?? day;

  useEffect(() => {
    if (!ids || !date) return;
    const controller = new AbortController();
    const pending = ids.split(",");
    const requests = [];
    while (pending.length) {
      const params = new URLSearchParams({ day: date });
      for (const id of pending.splice(0, 80)) params.append("ids", id);
      requests.push(read("/api/board-probabilities?" + params, controller.signal));
    }
    Promise.all(requests).then(results => setBoard(Object.assign({}, ...results)))
      .catch(() => { if (!controller.signal.aborted) setBoard(false); });
    return () => controller.abort();
  }, [ids, date, attempt]);

  const eligible = roster.flatMap(player => {
    const game = upcoming.find(item => [item.home, item.away].includes(player.team));
    const projection = board?.[game.id + ":" + player.id];
    if (!projection || !Object.keys(projection.distributions).length) return [];
    const listings = date === marketSlate.date ? marketSlate.games[game.away + "@" + game.home] : null;
    const lines = listings?.find(([name]) => name === player.name)?.[1] ?? {};
    return [{ game, player, projection, lines }];
  });
  const rows = eligible.flatMap(item => {
    const bins = item.projection.distributions[metric];
    if (!bins?.length || (filter && item.game.id !== filter)) return [];
    const published = item.lines[metric];
    const line = published ? marketThreshold(published) : metrics[metric].line;
    return [{ ...item, line, name: item.player.name, tipoff: item.game.tipoff,
      matchup: item.game.away + " @ " + item.game.home,
      mean: bins.reduce((sum, bin) => sum + bin.points * bin.probability, 0),
      over: marketChances(bins, String(line)).up }];
  });
  rows.sort((a, b) => {
    const left = a[sort.key], right = b[sort.key];
    return sort.direction * (typeof left === "string" ? left.localeCompare(right) : left - right);
  });
  const start = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1)) * pageSize;
  const failed = error || playerError || board === false;
  const loading = !failed && (!slate || !players || (ids && !board));
  const stats = [slate?.synced_at ? slate.games.length : "—", eligible.length,
    eligible.reduce((total, item) => total + Object.keys(item.projection.distributions).length, 0)];
  function heading(key, label) {
    const active = sort.key === key;
    return <th aria-sort={active ? (sort.direction === 1 ? "ascending" : "descending") : undefined}>
      <button className="plain" onClick={() => {
        setSort({ key, direction: active ? -sort.direction : (key === "mean" || key === "over" ? -1 : 1) });
        setPage(0);
      }}>{label}{active && <span>{sort.direction === 1 ? " ↑" : " ↓"}</span>}</button>
    </th>;
  }
  const selectedMatch = upcoming.find(game => game.id === filter);
  return <>
    <section className="hero">
      <div className="league"><i />NBA <span>/</span>
        <label>{date ? dateLabel.format(new Date(date + "T12:00:00Z")) : now ? dateLabel.format(now) : "Today"}
          {dates.length > 0 && <><Icon name="down" /><select aria-label="Forecast date" value={date}
            onChange={event => selectDay(event.target.value)}>
            {dates.map(item => <option key={item.value} value={item.value}>{item.full}</option>)}
          </select></>}
        </label>
      </div>
      <h1>Daily Forecasts</h1>
      <div className="totals">{["Games", "Players", "Projections"].map((label, index) =>
        <span key={label}>{loading ? <i className="pulse" /> : <b>{failed && index ? "—" : stats[index]}</b>} {label}</span>)}</div>
    </section>
    <div className="tools">
      <h2>Player projections</h2>
      <div className="tabs" role="group" aria-label="Projection statistic">
        {Object.entries(metrics).map(([code, item]) => <button key={code} title={item.label}
          aria-pressed={code === metric} onClick={() => { setMetric(code); setPage(0); }}>
          {code === "PRA" ? code : item.label}</button>)}
      </div>
      <label className="games-filter"><Icon name="filter" />
        {selectedMatch ? selectedMatch.away + " @ " + selectedMatch.home : "All games"}
        <Icon name="down" />
        <select aria-label="Filter by game" value={filter} onChange={event => { setFilter(event.target.value); setPage(0); }}>
          <option value="">All games</option>
          {upcoming.map(game => <option key={game.id} value={game.id}>{game.away} @ {game.home}</option>)}
        </select>
      </label>
      <button className="primary-cta" onClick={onOpenLab}>Open Probability Lab <Icon name="arrow" /></button>
    </div>
    {failed ? <div className="empty" role="alert">
      <h2>{playerError || (error ? "Schedule unavailable" : "Player projections unavailable")}</h2>
      <button onClick={() => {
        if (playerError) window.location.reload();
        else if (error) onRetry();
        else { setBoard(null); retry(attempt + 1); }
      }}>Retry</button>
    </div> : loading ? <Skeleton label="Loading forecasts" count={8} /> : !rows.length ?
      <div className="empty"><h2>{!slate.synced_at ? "Schedule pending" : !slate.games.length ? "No NBA games scheduled"
        : !upcoming.length ? "Pregame projections are closed" : "No projections available for this selection"}</h2>
        <a href="#schedule">Browse matchups and results</a></div> :
      <>
        <div className="board" tabIndex={0} role="region" aria-label="Player projections">
          <table><thead><tr>{heading("name", "Player")}{heading("matchup", "Matchup")}{heading("tipoff", "Tipoff CT")}
            <th>Last 10 avg</th><th>Last 10</th>{heading("line", "Line")}{heading("mean", "Projection")}
            {heading("over", "Over %")}<th aria-label="Watchlist" /></tr></thead>
            <tbody>{rows.slice(start, start + pageSize).map(row => {
              const { game, player, projection, lines } = row;
              const watched = saved.includes(player.id);
              return <tr key={player.id}>
                <td><button className="plain athlete" title={"If active · " + projection.status}
                  onClick={() => onSelectPlayer({ ...game, slateDate: date, projection }, player.id, lines, metric)}>
                  <Logo team={player.team} />{player.name}</button></td>
                <td>{row.matchup}</td><td>{time.format(new Date(row.tipoff))}</td>
                <Recent key={metric} row={row} date={date} metric={metric} />
                <td>{row.line}{lines[metric] && "*"}</td><td className="estimate">{row.mean.toFixed(1)}</td>
                <td><div className="prob">{Math.round(row.over * 100)}%
                  <i><b style={{ width: row.over * 100 + "%" }} /></i></div></td>
                <td><button className="plain mark" aria-label={"Save " + player.name} aria-pressed={watched}
                  onClick={() => toggleSaved(player.id)}><Icon name="save" filled={watched} /></button></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        <div className="foot">
          <p>Estimates assume the player appears. Over % uses the Lab reference line{rows.some(row => row.lines[metric]) ? " or a published line (*)" : ""}.</p>
          {rows.length > pageSize && <div><button disabled={!start} onClick={() => setPage(start / pageSize - 1)}>Previous</button>
            {start + 1}–{Math.min(start + pageSize, rows.length)} of {rows.length}
            <button disabled={start + pageSize >= rows.length} onClick={() => setPage(start / pageSize + 1)}>Next</button></div>}
        </div>
      </>}
  </>;
}
