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
    <h2>NBA 赛程</h2>
    <form onSubmit={selectDay}>
      <label htmlFor="schedule-date">比赛日期（美国中部时间）</label>
      <div className="actions">
        <input key={day || slate?.date || ""} id="schedule-date" name="day" type="date"
          defaultValue={day || slate?.date || ""} required />
        <button type="submit">查赛程</button>
      </div>
    </form>
    {error && <p role="alert">赛程查询失败，请稍后重试。</p>}
    {!slate && !error && <p role="status">正在读取赛程…</p>}
    {slate && <>
      {slate.synced_at === null
        ? <p role="status">这一天的赛程尚未同步。</p>
        : slate.games.length === 0
          ? <p role="status">NBA 官方赛程显示当天无比赛。</p>
          : <ul className="schedule-list">
              {slate.games.map(game => <li key={game.id}>
                <strong>{game.away} @ {game.home}</strong>
                <time dateTime={game.tipoff}>{tipoffTime.format(new Date(game.tipoff))} CT</time>
                <span>{game.status_code === 1 && /\d.* ET$/.test(game.status_text) ? "未开赛" : game.status_text}</span>
                {game.status_code === 1 && Date.parse(game.tipoff) > Date.now() &&
                  <button type="button" aria-pressed={selectedGame?.id === game.id}
                    onClick={() => onSelectGame(game)}>查看赛前概率</button>}
              </li>)}
            </ul>}
      <a href={"https://www.nba.com/games?date=" + slate.date}>查看 NBA 官方赛程</a>
    </>}
  </section>;
}
