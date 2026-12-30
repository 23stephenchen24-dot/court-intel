"use client";

import { Skeleton } from "./ui";

import { useEffect, useState } from "react";

const percent = value => (value * 100).toFixed(1) + "%";
const x = probability => 78 + probability * 438;
const y = probability => 284 - probability * 246;
const ticks = [0, 0.25, 0.5, 0.75, 1];
const models = [
  { key: "model", label: "Recency-weighted", color: "#ccff33", marker: "circle" },
  { key: "baseline", label: "Equal-weight baseline", color: "#dadbda", marker: "square" },
];

function CalibrationChart({ report, series = models }) {
  return <svg className="calibration-chart" viewBox="0 0 550 330" role="img"
    aria-label="Calibration chart with average predicted probability on the horizontal axis and observed hit rate on the vertical axis">
    {ticks.map(value => <g key={value}>
      <line x1={x(0)} x2={x(1)} y1={y(value)} y2={y(value)} stroke="#292929" />
      <text x={x(0) - 8} y={y(value) + 4} textAnchor="end" fill="#a1a1aa">{value * 100}%</text>
      <text x={x(value)} y={y(0) + 18} textAnchor="middle" fill="#a1a1aa">{value * 100}%</text>
    </g>)}
    <text x={x(0)} y="20" fill="#a1a1aa">Observed hit rate</text>
    <text x={x(0.5)} y="323" fill="#a1a1aa" textAnchor="middle">Mean predicted probability</text>
    <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="#a1a1aa" strokeDasharray="5 4" />
    {series.flatMap(({ key, label, color, marker }) => report[key].bins.map(bin => {
      const cx = x(bin.mean_probability);
      const cy = y(bin.observed_rate);
      const title = `${label} · Predicted ${percent(bin.mean_probability)} · Observed ${percent(bin.observed_rate)} · ${bin.count} samples`;
      return marker === "circle"
        ? <circle key={key + bin.lower} cx={cx} cy={cy} r="4.5" fill={color}><title>{title}</title></circle>
        : <rect key={key + bin.lower} x={cx - 4} y={cy - 4} width="8" height="8" fill={color}><title>{title}</title></rect>;
    }))}
  </svg>;
}

const calibrationSeries = [
  { key: "unadjusted", label: "Before calibration", color: "#ccff33", marker: "circle" },
  { key: "adjusted", label: "After calibration", color: "#dadbda", marker: "square" },
];

function CalibrationExperiment({ comparison }) {
  return <section className="calibration-experiment">
    <h3>Calibration experiment</h3>
    <p>Fit on {comparison.fit_count.toLocaleString("en-US")} records from {comparison.fit_start} to {comparison.fit_through}. Tested on {comparison.test_count.toLocaleString("en-US")} later records from {comparison.test_start} to {comparison.test_through}.</p>
    <div className="table-wrap">
      <table>
        <thead><tr><th scope="col">Same held-out games</th><th scope="col">Brier score</th><th scope="col">Log loss</th></tr></thead>
        <tbody>{calibrationSeries.map(({ key, label }) => <tr key={key}>
          <th scope="row">{label}</th>
          <td>{comparison[key].brier.toFixed(5)}</td>
          <td>{comparison[key].log_loss.toFixed(5)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="chart-key"><span>● Before calibration</span><span>■ After calibration</span></p>
    <CalibrationChart report={comparison} series={calibrationSeries} />
    <p>This experiment uses lines based on each player’s pregame scoring average. The calculator uses the raw recency-weighted probabilities.</p>
  </section>;
}

export default function Accuracy() {
  const [report, setReport] = useState(null);
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/backtests/points", { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (response.status === 404) { setStatus("empty"); return; }
        if (!response.ok) throw new Error("Backtest unavailable");
        setReport(await response.json());
        setStatus("ready");
      })
      .catch(error => { if (error.name !== "AbortError") setStatus("error"); });
    return () => controller.abort();
  }, []);

  return <section className="panel" id="accuracy">
    <h2>Points backtest</h2>
    {status === "loading" && <Skeleton label="Loading backtest report…" />}
    {status === "empty" && <p role="status">No completed points backtest.</p>}
    {status === "error" && <p role="alert">The backtest report is temporarily unavailable.</p>}
    {status === "ready" && report && <>
      <p>{report.first_evaluated_game} to {report.last_evaluated_game} · {report.player_count.toLocaleString("en-US")} players · {report.sample_count.toLocaleString("en-US")} player-game records</p>
      <div className="table-wrap">
        <table>
          <thead><tr><th scope="col">Model</th><th scope="col">Brier score</th><th scope="col">Log loss</th></tr></thead>
          <tbody>{models.map(({ key, label }) => <tr key={key}>
            <th scope="row">{label}</th>
            <td>{report[key].brier.toFixed(5)}</td>
            <td>{report[key].log_loss.toFixed(5)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p>Lower scores indicate less probability error in this sample. Points closer to the dashed line indicate closer agreement between predictions and observed results.</p>
      <p className="chart-key"><span>● Recency-weighted</span><span>■ Equal-weight baseline</span></p>
      <CalibrationChart report={report} />
      <details>
        <summary>View probability bins and sample counts</summary>
        <div className="table-wrap">
          <table>
            <thead><tr><th scope="col">Model</th><th scope="col">Probability range</th><th scope="col">Mean forecast</th><th scope="col">Observed hit rate</th><th scope="col">Sample count</th></tr></thead>
            <tbody>{models.flatMap(({ key, label }) => report[key].bins.map(bin => <tr key={key + bin.lower}>
              <td>{label}</td>
              <td>{Math.round(bin.lower * 100)}–{Math.round(bin.upper * 100)}%</td>
              <td>{percent(bin.mean_probability)}</td>
              <td>{percent(bin.observed_rate)}</td>
              <td>{bin.count}</td>
            </tr>))}</tbody>
          </table>
        </div>
      </details>
      <p>Each line is the player’s pregame scoring average rounded down plus 0.5. Both models use the same prior games. The backtest skips {report.skipped_insufficient_history} records with insufficient history and includes only players who appeared. The active model is uncalibrated.</p>
      {report.calibration && <CalibrationExperiment comparison={report.calibration} />}
    </>}
  </section>;
}
