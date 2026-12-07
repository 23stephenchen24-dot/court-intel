// Date-specific public DraftKings Network snapshot. Alternate lines keep their original notation.
export const marketSlate = {
  date: "2026-12-07",
  source: "DraftKings Network",
  url: "https://dknetwork.draftkings.com/draftkings-sportsbook-player-props/?tb_edate=today&tb_eg=42648&tb_view=2",
  games: {
    "MIA@IND": [
      ["Tyrese Haliburton", { REB: "6+" }],
      ["Davion Mitchell", { PTS: "15+" }],
      ["Giannis Antetokounmpo", { PTS: "25+", PRA: "40+" }],
      ["Kelly Oubre Jr.", { PTS: "12+" }],
      ["Bam Adebayo", { AST: "8+" }],
      ["Pascal Siakam", { AST: "4+" }],
    ],
    "CHA@TOR": [
      ["Scottie Barnes", { PTS: "25+" }],
      ["Grayson Allen", { REB: "6+" }],
      ["RJ Barrett", { PTS: "18+", AST: "4+" }],
      ["Grant Williams", { PTS: "6+" }],
    ],
    "BKN@CHI": [
      ["Isaac Okoro", { REB: "6+" }],
      ["Tre Jones", { PTS: "15+" }],
      ["Matas Buzelis", { PTS: "20+" }],
    ],
    "GSW@NOP": [
      ["Herbert Jones", { REB: "6+" }],
      ["Jalen Green", { PTS: "15+" }],
      ["Stephen Curry", { PTS: "25+" }],
      ["Jeremiah Fears", { PTS: "16.5", AST: "6+" }],
      ["Yaxel Lendeborg", { PTS: "18+" }],
      ["Zion Williamson", { PTS: "20+", PRA: "25+" }],
      ["De'Anthony Melton", { AST: "5+" }],
    ],
  },
};

export function marketThreshold(line) {
  return line.endsWith("+") ? Number(line.slice(0, -1)) - 0.5 : Number(line);
}

export function marketChances(distribution, line) {
  if (!distribution?.length) return null;
  const threshold = marketThreshold(line);
  const chance = predicate => distribution.reduce(
    (sum, bin) => sum + (predicate(bin.points, threshold) ? bin.probability : 0), 0
  );
  return {
    up: chance((points, limit) => points > limit),
    down: chance((points, limit) => points < limit),
    push: chance((points, limit) => points === limit),
  };
}
