"use client";

import { useEffect, useState } from "react";
import { marketSlate } from "./market-slate";

const tipoffTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export default function Schedule({ players, onSelectPlayer }) {
  const [day, setDay] = useState("");
  const [slate, setSlate] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const params = day ? "?" + new URLSearchParams({ day }) : "";
    fetch("/api/schedule" + params, { signal: controller.signal, cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error("Schedule unavailable");
        return response.json();
      })
      .then(setSlate)
      .catch(reason => {
        if (reason.name !== "AbortError") setError(true);
      });
    return () => controller.abort();
  }, [day]);

  function selectDay(event) {
    event.preventDefault();
    const requested = new FormData(event.currentTarget).get("day");
    if (!requested || requested === (day || slate?.date)) return;
    setSlate(null);
    setError(false);
    setDay(requested);
  }

  return <section className="panel" id="schedule">
    <h2>NBA Schedule</h2>
    <form onSubmit={selectDay}>
      <label htmlFor="schedule-date">Game date (Central Time)</label>
      <div className="actions">
        <input key={day || slate?.date || ""} id="schedule-date" name="day" type="date"
          defaultValue={day || slate?.date || ""} required />
        <button type="submit">Find games</button>
      </div>
    </form>
    {error && <p role="alert">Could not load the schedule. Try again shortly.</p>}
    {!slate && !error && <p role="status">Loading schedule…</p>}
    {slate && <>
      {slate.synced_at === null
        ? <p role="status">The schedule for this date has not been synced.</p>
        : slate.games.length === 0
          ? <p role="status">The NBA lists no games for this date.</p>
          : <ul className="schedule-list slate-grid">
              {slate.games.map(game => {
                const listed = slate.date === marketSlate.date
                  ? marketSlate.games[game.away + "@" + game.home] ?? [] : [];
                const rows = listed.flatMap(([name, lines]) => {
                  const player = players?.find(item => item.name === name &&
                    (item.team === game.away || item.team === game.home));
                  return player ? [{ player, lines }] : [];
                });
                return <li key={game.id}>
                  <div className="game-meta"><time dateTime={game.tipoff}>{tipoffTime.format(new Date(game.tipoff))} CT</time>
                    <span>{game.status_code === 1 && /\d.* ET$/.test(game.status_text) ? "Scheduled" : game.status_text}</span></div>
                  <strong className="game-teams"><span>{game.away}</span><small>@</small><span>{game.home}</span></strong>
                  {players == null && listed.length > 0 ? <p>Loading player data…</p>
                    : rows.length > 0 ? <ul className="market-players" aria-label={game.away + " at " + game.home + " players"}>
                    {rows.map(({ player, lines }) => <li key={player.id}>
                      <button type="button" className="market-player"
                        onClick={() => onSelectPlayer({ ...game, slateDate: slate.date }, player.id, lines)}>
                        <strong>{player.name}</strong><small>{player.team}</small>
                        <span>{Object.entries(lines).map(([code, line]) => `${code} ${line}`).join(" · ")}</span>
                      </button>
                    </li>)}
                  </ul> : <p>No verified market snapshot for this matchup.</p>}
                </li>;
              })}
            </ul>}
      <p className="schedule-sources"><a href={"https://www.nba.com/games?date=" + slate.date}>Official NBA schedule</a>
        {slate.date === marketSlate.date && <> · <a href={marketSlate.url}>{marketSlate.source} snapshot</a></>}
      </p>
    </>}
  </section>;
}
