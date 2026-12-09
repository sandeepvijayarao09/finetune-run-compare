/** One line of an eval results JSONL file (see docs/FORMAT.md). */
export interface EvalRecord {
  run_id: string;
  example_id: string;
  category: string;
  input?: string;
  reference?: string;
  output: string;
  metrics: Record<string, number>;
}

export interface ParseIssue {
  line: number;
  message: string;
}

export interface ParsedRun {
  runId: string;
  records: EvalRecord[];
  issues: ParseIssue[];
  metricNames: string[];
  /** lines that were rejected (not counted in records) */
  rejected: number;
}

export interface CompareOptions {
  /** metric used to label examples improved/regressed; defaults to the first shared metric */
  primaryMetric?: string;
  /** a change smaller than this (in the improving direction) counts as unchanged. Default 0. */
  threshold?: number;
  /** metrics where lower is better; defaults to a name heuristic (loss, latency, error, ...) */
  lowerIsBetter?: string[];
  /** bootstrap resamples for the confidence interval of the mean delta. Default 1000. */
  bootstrap?: number;
  seed?: number;
}

export interface MetricSummary {
  metric: string;
  higherIsBetter: boolean;
  n: number;
  meanA: number;
  meanB: number;
  /** meanB - meanA (raw, not direction-adjusted) */
  delta: number;
  ciLow: number;
  ciHigh: number;
  /** 95% CI of the mean paired delta excludes 0 */
  significant: boolean;
  improved: number;
  regressed: number;
  unchanged: number;
}

export interface CategorySummary {
  category: string;
  n: number;
  meanA: number;
  meanB: number;
  delta: number;
  ciLow: number;
  ciHigh: number;
  improved: number;
  regressed: number;
  /** this category got worse (significantly) while the overall primary metric did not */
  hiddenRegression: boolean;
}

export type ExampleStatus = "improved" | "regressed" | "unchanged";

export interface ExampleDiff {
  example_id: string;
  category: string;
  input?: string;
  reference?: string;
  outputA: string;
  outputB: string;
  metricsA: Record<string, number>;
  metricsB: Record<string, number>;
  /** metricsB - metricsA for metrics present in both */
  deltas: Record<string, number>;
  status: ExampleStatus;
  outputChanged: boolean;
}

export interface Comparison {
  runA: string;
  runB: string;
  primaryMetric: string;
  threshold: number;
  metrics: MetricSummary[];
  categories: CategorySummary[];
  examples: ExampleDiff[];
  onlyInA: string[];
  onlyInB: string[];
  issues: { a: ParseIssue[]; b: ParseIssue[] };
}

export type DiffOp = { op: "eq" | "del" | "ins"; text: string };
