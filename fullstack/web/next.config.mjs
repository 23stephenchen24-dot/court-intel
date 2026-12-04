const backend = process.env.COURT_INTEL_API_ORIGIN ?? "http://127.0.0.1:8001";

export default {
  async rewrites() {
    return [
      { source: "/api/schedule", destination: backend + "/api/schedule" },
      { source: "/api/players", destination: backend + "/api/players" },
      { source: "/api/replays/:playerId", destination: backend + "/api/replays/:playerId" },
    ];
  },
};
