export function Skeleton({ label, count = 4 }) {
  return <div role="status" aria-label={label} className="skeleton">
    {Array.from({ length: count }, (_, i) => <div key={i}><i /><i /><i /><i /></div>)}
  </div>;
}

export function Icon({ name, filled }) {
  const paths = {
    search: "M17 17l5 5 M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0",
    menu: "M2 5h20M2 12h20M2 19h20",
    close: "M4 4l16 16M20 4L4 20",
    arrow: "M5 19L19 5M6 5h13v13",
    save: "M5 3h14v18l-7-5-7 5z",
    filter: "M2 4h20l-8 9v8l-4-2v-6z",
    down: "M5 9l7 7 7-7",
  };
  return <svg className="icon" aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill={filled ? "currentColor" : "none"}>
    <path d={paths[name]} />
  </svg>;
}
