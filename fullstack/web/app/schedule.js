"use client";

import { useEffect, useState } from "react";

const tipoffTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export default function Schedule({ selectedGame, onSelectGame }) {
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
    onSelectGame(null);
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
              {slate.games.map(game => <li key={game.id}>
                <div className="game-meta"><time dateTime={game.tipoff}>{tipoffTime.format(new Date(game.tipoff))} CT</time>
                  <span>{game.status_code === 1 && /\d.* ET$/.test(game.status_text) ? "Scheduled" : game.status_text}</span></div>
                <strong className="game-teams"><span>{game.away}</span><small>@</small><span>{game.home}</span></strong>
                {game.status_code === 1 && Date.parse(game.tipoff) > Date.now() &&
                  <button type="button" aria-pressed={selectedGame?.id === game.id}
                    onClick={() => onSelectGame({ ...game, slateDate: slate.date })}>View pregame forecast</button>}
              </li>)}
            </ul>}
      <a href={"https://www.nba.com/games?date=" + slate.date}>Official NBA schedule</a>
    </>}
  </section>;
}
