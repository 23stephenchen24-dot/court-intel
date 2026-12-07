"use client";

import { useEffect, useState } from "react";

export default function PlayerHistory({ player }) {
  const [games, setGames] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/players/${player.id}/history`, { signal: controller.signal, cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error("History unavailable");
        return response.json();
      })
      .then(setGames)
      .catch(error => { if (error.name !== "AbortError") setFailed(true); });
    return () => controller.abort();
  }, [player.id]);

  const ceiling = Math.max(1, ...(games ?? []).map(game => game.points));
  return <section className="panel history-panel">
    <h2>{player.name} · Points in the last 10 games</h2>
    {failed && <p role="alert">Player history is temporarily unavailable.</p>}
    {!games && !failed && <p role="status">Loading game logs…</p>}
    {games?.length === 0 && <p>No game logs available.</p>}
    {games?.length > 0 && <>
      <svg viewBox="0 0 600 190" role="img" aria-label="Points in the last ten games, oldest to newest">
        <line x1="0" x2="600" y1="164" y2="164" stroke="#45566e" />
        {[...games].reverse().map((game, index) => {
          const x = 30 + index * 60;
          const height = 130 * game.points / ceiling;
          return <g key={game.id}>
            <rect x={x - 17} y={164 - height} width="34" height={height} rx="3" fill="#79aaff" />
            <text x={x} y={157 - height} textAnchor="middle" fill="#eaf0fa">{game.points}</text>
            <text x={x} y="182" textAnchor="middle" fill="#aec0d8">{game.date.slice(5)}</text>
          </g>;
        })}
      </svg>
      <div className="table-wrap"><table>
        <thead><tr><th scope="col">Date</th><th scope="col">Matchup</th><th scope="col">Points</th><th scope="col">Minutes</th></tr></thead>
        <tbody>{games.map(game => <tr key={game.id}>
          <td>{game.date}</td><td>{game.matchup}</td><td>{game.points}</td><td>{game.minutes.toFixed(1)}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
  </section>;
}
