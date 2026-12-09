import type {
  CategorySummary,
  Comparison,
  CompareOptions,
  EvalRecord,
  ExampleDiff,
  ExampleStatus,
  MetricSummary,
  ParsedRun,
} from "./types.ts";
import { bootstrapMeanCI, mean } from "./stats.ts";

const LOWER_IS_BETTER = /(loss|latency|error|err_rate|perplexity|ppl|time|cost|wer|cer|toxicity)/i;
const EPS = 1e-12;

export function isHigherBetter(metric: string, lowerIsBetter?: string[]): boolean {
  if (lowerIsBetter) return !lowerIsBetter.includes(metric);
  return !LOWER_IS_BETTER.test(metric);
}

function classify(signedDelta: number, threshold: number): ExampleStatus {
  if (signedDelta > threshold + EPS) return "improved";
  if (signedDelta < -threshold - EPS) return "regressed";
  return "unchanged";
}

/**
 * Join two runs on example_id and compute per-metric deltas with bootstrap CIs, per-category breakdowns of the
 * primary metric, and a per-example improved/regressed/unchanged label. Only examples present in both runs
 * enter the statistics; the rest are listed in onlyInA / onlyInB.
 */
export function compareRuns(a: ParsedRun, b: ParsedRun, opts: CompareOptions = {}): Comparison {
  const threshold = Math.max(0, opts.threshold ?? 0);
  const resamples = opts.bootstrap ?? 1000;
  const seed = opts.seed ?? 7;

  const byIdB = new Map<string, EvalRecord>(b.records.map((r) => [r.example_id, r]));
  const idsA = new Set(a.records.map((r) => r.example_id));
  const pairs: [EvalRecord, EvalRecord][] = [];
  const onlyInA: string[] = [];
  for (const ra of a.records) {
    const rb = byIdB.get(ra.example_id);
    if (rb) pairs.push([ra, rb]);
    else onlyInA.push(ra.example_id);
  }
  const onlyInB = b.records.filter((r) => !idsA.has(r.example_id)).map((r) => r.example_id);

  const shared = a.metricNames.filter((m) => b.metricNames.includes(m));
  let primaryMetric = opts.primaryMetric ?? shared[0] ?? "";
  if (opts.primaryMetric && !shared.includes(opts.primaryMetric)) primaryMetric = shared[0] ?? "";

  const metrics: MetricSummary[] = [];
  for (const m of shared) {
    const hib = isHigherBetter(m, opts.lowerIsBetter);
    const va: number[] = [];
    const vb: number[] = [];
    const d: number[] = [];
    let improved = 0;
    let regressed = 0;
    let unchanged = 0;
    for (const [ra, rb] of pairs) {
      const x = ra.metrics[m];
      const y = rb.metrics[m];
      if (x === undefined || y === undefined) continue;
      va.push(x);
      vb.push(y);
      d.push(y - x);
      const s = classify(hib ? y - x : x - y, threshold);
      if (s === "improved") improved++;
      else if (s === "regressed") regressed++;
      else unchanged++;
    }
    const [lo, hi] = bootstrapMeanCI(d, resamples, seed);
    metrics.push({
      metric: m,
      higherIsBetter: hib,
      n: d.length,
      meanA: mean(va),
      meanB: mean(vb),
      delta: mean(d),
      ciLow: lo,
      ciHigh: hi,
      significant: d.length > 1 && (lo > EPS || hi < -EPS),
      improved,
      regressed,
      unchanged,
    });
  }

  const primary = metrics.find((s) => s.metric === primaryMetric);
  const hibP = primary?.higherIsBetter ?? true;
  const examples: ExampleDiff[] = pairs.map(([ra, rb]) => {
    const deltas: Record<string, number> = {};
    for (const m of shared)
      if (ra.metrics[m] !== undefined && rb.metrics[m] !== undefined) deltas[m] = rb.metrics[m] - ra.metrics[m];
    const dp = deltas[primaryMetric];
    const status: ExampleStatus = dp === undefined ? "unchanged" : classify(hibP ? dp : -dp, threshold);
    return {
      example_id: ra.example_id,
      category: ra.category,
      input: ra.input ?? rb.input,
      reference: ra.reference ?? rb.reference,
      outputA: ra.output,
      outputB: rb.output,
      metricsA: ra.metrics,
      metricsB: rb.metrics,
      deltas,
      status,
      outputChanged: ra.output !== rb.output,
    };
  });

  // overall primary metric got worse? (direction-adjusted)
  const overallWorse = primary ? (hibP ? primary.ciHigh < -EPS : primary.ciLow > EPS) : false;
  const groups = new Map<string, ExampleDiff[]>();
  for (const e of examples) {
    const g = groups.get(e.category) ?? [];
    g.push(e);
    groups.set(e.category, g);
  }
  const categories: CategorySummary[] = [...groups.entries()]
    .map(([category, ex]) => {
      const withP = ex.filter((e) => e.deltas[primaryMetric] !== undefined);
      const d = withP.map((e) => e.deltas[primaryMetric]);
      const [lo, hi] = bootstrapMeanCI(d, resamples, seed);
      const catWorse = withP.length > 1 && (hibP ? hi < -EPS : lo > EPS);
      return {
        category,
        n: withP.length,
        meanA: mean(withP.map((e) => e.metricsA[primaryMetric])),
        meanB: mean(withP.map((e) => e.metricsB[primaryMetric])),
        delta: mean(d),
        ciLow: lo,
        ciHigh: hi,
        improved: ex.filter((e) => e.status === "improved").length,
        regressed: ex.filter((e) => e.status === "regressed").length,
        hiddenRegression: catWorse && !overallWorse,
      };
    })
    .sort((x, y) => (hibP ? x.delta - y.delta : y.delta - x.delta)); // worst first

  return {
    runA: a.runId,
    runB: b.runId,
    primaryMetric,
    threshold,
    metrics,
    categories,
    examples,
    onlyInA,
    onlyInB,
    issues: { a: a.issues, b: b.issues },
  };
}
