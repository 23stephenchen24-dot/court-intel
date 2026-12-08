const backend = process.env.COURT_INTEL_API_ORIGIN ?? "http://127.0.0.1:8001";

export default {
  async rewrites() {
    return [
      { source: "/api/board-probabilities", destination: backend + "/api/board-probabilities" },
      { source: "/api/form", destination: backend + "/api/form" },
      { source: "/api/backtests/points", destination: backend + "/api/backtests/points" },
      { source: "/api/games/:gameId/forecasts/:playerId", destination: backend + "/api/games/:gameId/forecasts/:playerId" },
      { source: "/api/games/:gameId/box-score", destination: backend + "/api/games/:gameId/box-score" },
      { source: "/api/schedule", destination: backend + "/api/schedule" },
      { source: "/api/players/:playerId/history", destination: backend + "/api/players/:playerId/history" },
      { source: "/api/players", destination: backend + "/api/players" },
      { source: "/api/replays/:playerId", destination: backend + "/api/replays/:playerId" },
    ];
  },
};
