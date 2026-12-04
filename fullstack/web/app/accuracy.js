"use client";

import { useEffect, useState } from "react";

const percent = value => (value * 100).toFixed(1) + "%";
const x = probability => 78 + probability * 438;
const y = probability => 284 - probability * 246;
const ticks = [0, 0.25, 0.5, 0.75, 1];
const models = [
  { key: "model", label: "近期加权", color: "#65dfa4", marker: "circle" },
  { key: "baseline", label: "等权基准", color: "#92b6f3", marker: "square" },
];

function CalibrationChart({ report, series = models }) {
  return <svg className="calibration-chart" viewBox="0 0 550 330" role="img"
    aria-label="校准图，横轴为平均预测概率，纵轴为实际命中率">
    {ticks.map(value => <g key={value}>
      <line x1={x(0)} x2={x(1)} y1={y(value)} y2={y(value)} stroke="#2b3a51" />
      <text x={x(0) - 8} y={y(value) + 4} textAnchor="end" fill="#aec0d8">{value * 100}%</text>
      <text x={x(value)} y={y(0) + 18} textAnchor="middle" fill="#aec0d8">{value * 100}%</text>
    </g>)}
    <text x={x(0)} y="20" fill="#aec0d8">实际命中率</text>
    <text x={x(0.5)} y="323" fill="#aec0d8" textAnchor="middle">平均预测概率</text>
    <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="#aec0d8" strokeDasharray="5 4" />
    {series.flatMap(({ key, label, color, marker }) => report[key].bins.map(bin => {
      const cx = x(bin.mean_probability);
      const cy = y(bin.observed_rate);
      const title = `${label} · 预测 ${percent(bin.mean_probability)} · 命中 ${percent(bin.observed_rate)} · ${bin.count} 条`;
      return marker === "circle"
        ? <circle key={key + bin.lower} cx={cx} cy={cy} r="4.5" fill={color}><title>{title}</title></circle>
        : <rect key={key + bin.lower} x={cx - 4} y={cy - 4} width="8" height="8" fill={color}><title>{title}</title></rect>;
    }))}
  </svg>;
}

const calibrationSeries = [
  { key: "unadjusted", label: "校准前", color: "#65dfa4", marker: "circle" },
  { key: "adjusted", label: "校准后", color: "#92b6f3", marker: "square" },
];

function CalibrationExperiment({ comparison }) {
  return <section className="calibration-experiment">
    <h3>概率校准实验</h3>
    <p>用 {comparison.fit_start} 至 {comparison.fit_through} 的 {comparison.fit_count.toLocaleString("zh-CN")} 条记录拟合，再用 {comparison.test_start} 至 {comparison.test_through} 的 {comparison.test_count.toLocaleString("zh-CN")} 条记录测试。</p>
    <div className="table-wrap">
      <table>
        <thead><tr><th scope="col">同一批后续比赛</th><th scope="col">Brier 分数</th><th scope="col">对数损失</th></tr></thead>
        <tbody>{calibrationSeries.map(({ key, label }) => <tr key={key}>
          <th scope="row">{label}</th>
          <td>{comparison[key].brier.toFixed(5)}</td>
          <td>{comparison[key].log_loss.toFixed(5)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="chart-key"><span>● 校准前</span><span>■ 校准后</span></p>
    <CalibrationChart report={comparison} series={calibrationSeries} />
    <p>这项实验评估按赛前场均得分设定的目标线。概率计算器当前使用近期加权模型的原始概率。</p>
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
    <h2>模型表现 · 得分回测</h2>
    {status === "loading" && <p role="status">正在读取回测报告…</p>}
    {status === "empty" && <p role="status">尚未运行得分回测。</p>}
    {status === "error" && <p role="alert">回测报告暂不可用。</p>}
    {status === "ready" && report && <>
      <p>{report.first_evaluated_game} 至 {report.last_evaluated_game} · {report.player_count.toLocaleString("zh-CN")} 名球员 · {report.sample_count.toLocaleString("zh-CN")} 条球员比赛记录</p>
      <div className="table-wrap">
        <table>
          <thead><tr><th scope="col">模型</th><th scope="col">Brier 分数</th><th scope="col">对数损失</th></tr></thead>
          <tbody>{models.map(({ key, label }) => <tr key={key}>
            <th scope="row">{label}</th>
            <td>{report[key].brier.toFixed(5)}</td>
            <td>{report[key].log_loss.toFixed(5)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p>分数越低，表示这段样本里的概率误差越小。校准图的点越靠近虚线，该区间的预测概率越接近实际命中率。</p>
      <p className="chart-key"><span>● 近期加权</span><span>■ 等权基准</span></p>
      <CalibrationChart report={report} />
      <details>
        <summary>查看各概率区间和样本数</summary>
        <div className="table-wrap">
          <table>
            <thead><tr><th scope="col">模型</th><th scope="col">预测区间</th><th scope="col">平均预测</th><th scope="col">实际命中</th><th scope="col">样本数</th></tr></thead>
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
      <p>目标线取赛前样本场均得分向下取整后加 0.5。两种模型使用相同的赛前样本。样本不足的 {report.skipped_insufficient_history} 条记录已跳过。回测仅包含实际出场的球员，当前模型尚未做概率校准。</p>
      {report.calibration && <CalibrationExperiment comparison={report.calibration} />}
    </>}
  </section>;
}
