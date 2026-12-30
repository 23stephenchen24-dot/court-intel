export function Skeleton({ label, count = 4 }) {
  return <div role="status" aria-label={label} className="skeleton">
    {Array.from({ length: count }, (_, i) => <div key={i}><i /><i /><i /><i /></div>)}
  </div>;
}

export function Icon({ name, filled }) {
  const paths = {
    search: "M17 17l5 5 M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0",
    daily: "M4 20v-6M10 20V9M16 20V4M22 20V12",
    lab: "M9 3h6M10 3v7L4 20q0 1 1 1h14q1 0 1-1l-6-10V3M8 14h8",
    schedule: "M3 6h18v15H3zM3 11h18M8 3v5M16 3v5",
    history: "M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v6l4 2",
    accuracy: "M2 18l7-7 4 4 9-10M15 5h7v7",
    arrow: "M5 19L19 5M6 5h13v13",
    save: "M5 3h14v18l-7-5-7 5z",
    filter: "M2 4h20l-8 9v8l-4-2v-6z",
    down: "M5 9l7 7 7-7",
  };
  return <svg className="icon" aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill={filled ? "currentColor" : "none"}>
    <path d={paths[name === "watchlist" ? "save" : name]} />
  </svg>;
}
