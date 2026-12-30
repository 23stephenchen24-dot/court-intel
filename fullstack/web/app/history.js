"use client";

import { Skeleton } from "./ui";

import { useEffect, useState } from "react";
import { metrics } from "./metrics";

export default function PlayerHistory({ player, threshold, before, metric = "PTS" }) {
  const [games, setGames] = useState(null);
  const [failed, setFailed] = useState(false);
  const definition = metrics[metric];
  const [referenceLine, setReferenceLine] = useState(definition.line);
  const line = threshold ?? referenceLine;

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ metric });
    if (before) params.set("before", before);
    fetch(`/api/players/${player.id}/history?${params}`, { signal: controller.signal, cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error("History unavailable");
        return response.json();
      })
      .then(setGames)
      .catch(error => { if (error.name !== "AbortError") setFailed(true); });
    return () => controller.abort();
  }, [player.id, before, metric]);

  const average = games?.length ? games.reduce((sum, game) => sum + game.value, 0) / games.length : null;
  const ceiling = Math.max(1, line, ...(games ?? []).map(game => game.value));
  return <section className="panel history-panel">
    <h2>{player.name} · {metric} game log</h2>
    {failed && <p role="alert">Player history is temporarily unavailable.</p>}
    {!games && !failed && <Skeleton label="Loading game logs…" />}
    {games?.length === 0 && <p>No game logs available.</p>}
    {games?.length > 0 && <>
      {threshold == null && <label>Reference threshold
        <input type="number" min="0" max={definition.max} step="0.5" value={referenceLine}
          onChange={event => setReferenceLine(Math.max(0, Math.min(definition.max, Number(event.target.value))))} />
      </label>}
      <p>Historical results above {line} ({metric})</p>
      <div className="metrics history-metrics">
        <div><span>Average {metric} · {games.length} games</span><strong>{average.toFixed(1)}</strong></div>
        {[5, 10].map(count => {
          const sample = games.slice(0, count);
          return <div key={count}><span>Last {sample.length} games</span>
            <strong>{sample.filter(game => game.value > line).length}/{sample.length}</strong>
          </div>;
        })}
        <div><span>Average minutes</span><strong>{(games.reduce((sum, game) => sum + game.minutes, 0) / games.length).toFixed(1)}</strong></div>
      </div>
      <p>Historical hit counts describe past games. Forecasts use the model’s weighted distribution.</p>
      <svg viewBox="0 0 600 190" role="img" aria-label={definition.label + " in the last ten games, oldest to newest"}>
        <line x1="0" x2="600" y1="164" y2="164" stroke="#545754" />
        {[...games].reverse().map((game, index) => {
          const x = 30 + index * 60;
          const height = 130 * game.value / ceiling;
          return <g key={game.id}>
            <rect x={x - 17} y={164 - height} width="34" height={height} rx="3" fill={game.value > line ? "#ccff33" : "#686c66"} />
            <text x={x} y={157 - height} textAnchor="middle" fill="#eaf0fa">{game.value}</text>
            <text x={x} y="182" textAnchor="middle" fill="#a1a1aa">{game.date.slice(5)}</text>
          </g>;
        })}
        <line x1="0" x2="600" y1={164 - 130 * line / ceiling} y2={164 - 130 * line / ceiling}
          stroke="#f5f5f5" strokeDasharray="5 4" />
      </svg>
      <div className="table-wrap"><table>
        <thead><tr><th scope="col">Date</th><th scope="col">Matchup</th><th scope="col">{metric}</th><th scope="col">Minutes</th></tr></thead>
        <tbody>{games.map(game => <tr key={game.id}>
          <td>{game.date}</td><td>{game.matchup}</td><td>{game.value}</td><td>{game.minutes.toFixed(1)}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
  </section>;
}
