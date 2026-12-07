const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });

export default function MarketChances({ chances }) {
  return <span className="market-chances">
    <span>UP <strong>{percent.format(chances.up)}</strong></span>
    <span>DOWN <strong>{percent.format(chances.down)}</strong></span>
    {chances.push > 0 && <span>PUSH <strong>{percent.format(chances.push)}</strong></span>}
  </span>;
}
