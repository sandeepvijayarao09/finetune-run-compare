import type { CategorySummary, Comparison, MetricSummary } from "../../../../packages/core/src/index.ts";

export function fmt(x: number, digits = 3): string {
  if (!Number.isFinite(x)) return "–";
  return x.toFixed(digits);
}

export function signed(x: number, digits = 3): string {
  if (!Number.isFinite(x)) return "–";
  return (x > 0 ? "+" : "") + x.toFixed(digits);
}

/** good / bad / flat after adjusting for the metric's direction */
function tone(delta: number, higherIsBetter: boolean, significant: boolean): string {
  if (!significant || delta === 0) return "flat";
  return (delta > 0) === higherIsBetter ? "good" : "bad";
}

export function MetricTable({ c }: { c: Comparison }) {
  return (
    <table className="tbl" data-testid="metric-table">
      <thead>
        <tr>
          <th>metric</th>
          <th className="num">n</th>
          <th className="num">{c.runA}</th>
          <th className="num">{c.runB}</th>
          <th className="num">delta</th>
          <th className="num">95% CI</th>
          <th className="num">improved</th>
          <th className="num">regressed</th>
        </tr>
      </thead>
      <tbody>
        {c.metrics.map((m: MetricSummary) => (
          <tr key={m.metric} className={m.metric === c.primaryMetric ? "primary" : ""}>
            <td>
              {m.metric}
              <span className="dir" title={m.higherIsBetter ? "higher is better" : "lower is better"}>
                {m.higherIsBetter ? " ↑" : " ↓"}
              </span>
              {m.metric === c.primaryMetric && <span className="tag">primary</span>}
            </td>
            <td className="num">{m.n}</td>
            <td className="num">{fmt(m.meanA)}</td>
            <td className="num">{fmt(m.meanB)}</td>
            <td className={"num delta " + tone(m.delta, m.higherIsBetter, m.significant)}>
              {signed(m.delta)}
              {m.significant ? "" : " (ns)"}
            </td>
            <td className="num muted">
              [{signed(m.ciLow)}, {signed(m.ciHigh)}]
            </td>
            <td className="num good">{m.improved}</td>
            <td className="num bad">{m.regressed}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function CategoryTable({
  c,
  selected,
  onToggle,
}: {
  c: Comparison;
  selected: Set<string>;
  onToggle: (cat: string) => void;
}) {
  const hib = c.metrics.find((m) => m.metric === c.primaryMetric)?.higherIsBetter ?? true;
  return (
    <table className="tbl" data-testid="category-table">
      <thead>
        <tr>
          <th></th>
          <th>category</th>
          <th className="num">n</th>
          <th className="num">{c.runA}</th>
          <th className="num">{c.runB}</th>
          <th className="num">delta ({c.primaryMetric})</th>
          <th className="num">95% CI</th>
          <th className="num">regressed</th>
        </tr>
      </thead>
      <tbody>
        {c.categories.map((k: CategorySummary) => {
          const sig = k.n > 1 && (k.ciLow > 0 || k.ciHigh < 0);
          return (
            <tr key={k.category} className={selected.has(k.category) ? "sel" : ""}>
              <td>
                <input
                  type="checkbox"
                  aria-label={`filter ${k.category}`}
                  checked={selected.has(k.category)}
                  onChange={() => onToggle(k.category)}
                />
              </td>
              <td>
                {k.category}
                {k.hiddenRegression && (
                  <span className="tag bad" title="this category got significantly worse while the overall metric did not">
                    hidden regression
                  </span>
                )}
              </td>
              <td className="num">{k.n}</td>
              <td className="num">{fmt(k.meanA)}</td>
              <td className="num">{fmt(k.meanB)}</td>
              <td className={"num delta " + tone(k.delta, hib, sig)}>{signed(k.delta)}</td>
              <td className="num muted">
                [{signed(k.ciLow)}, {signed(k.ciHigh)}]
              </td>
              <td className="num bad">{k.regressed}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
