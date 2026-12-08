import Link from "next/link";
import { notFound } from "next/navigation";

export const metadata = { title: "Box Score · Court Intel" };

const columns = [
  ["Player", "name"], ["MIN", "minutes"], ["PTS", "points"],
  ["FG", "fg"], ["FT", "ft"], ["REB", "rebounds"], ["AST", "assists"],
  ["STL", "steals"], ["BLK", "blocks"], ["TO", "turnovers"], ["PF", "fouls"], ["PRA", "pra"],
];

function cell(player, key) {
  if (key === "fg") return `${player.fgm}/${player.fga}`;
  if (key === "ft") return `${player.ftm}/${player.fta}`;
  if (key === "minutes") {
    const match = /^PT(?:(\d+)M)?(\d+)(?:\.\d+)?S$/.exec(player.minutes);
    return match ? `${match[1] ?? 0}:${match[2].padStart(2, "0")}` : player.minutes;
  }
  return player[key] ?? "—";
}

export default async function GameBoxScore({ params, searchParams }) {
  const { gameId } = await params;
  const { day } = await searchParams;
  if (!/^[0-9]{10}$/.test(gameId)) notFound();
  const backend = process.env.COURT_INTEL_API_ORIGIN ?? "http://127.0.0.1:8001";
  let game;
  try {
    const response = await fetch(`${backend}/api/games/${gameId}/final-stats`, {
      cache: "no-store", signal: AbortSignal.timeout(12000),
    });
    if (response.ok) game = await response.json();
  } catch {
    // Keep the page and return navigation available during upstream outages.
  }
  const matchups = typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? `/?day=${day}#schedule` : "/#schedule";
  return <main className="game-box-page">
    <Link href={matchups}>← Back to Matchups</Link>
    <h1>Box Score</h1>
    {game ? <>
      <p className="final-score">{game.teams[0].code} {game.teams[0].score}
        <span>–</span>{game.teams[1].score} {game.teams[1].code} · {game.status}</p>
      {game.teams.map(team => <section className="panel box-table" key={team.code}>
        <table>
          <caption>{team.code} player stats</caption>
          <thead><tr>{columns.map(([label, key]) => <th scope="col" key={key}>{label}</th>)}</tr></thead>
          <tbody>{team.players.map(player => <tr key={player.id}>
            <th scope="row">{player.name}</th>
            {columns.slice(1).map(([, key]) => <td key={key}>{cell(player, key)}</td>)}
          </tr>)}</tbody>
        </table>
      </section>)}
      <p>FG and FT show makes/attempts · <a href={`https://www.nba.com/game/${gameId}/box-score`}>NBA official box score</a></p>
    </> : <p role="status">The official final box score is currently unavailable.</p>}
  </main>;
}
