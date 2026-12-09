// Terminal version of the comparison: node scripts/compare-cli.ts A.jsonl B.jsonl [--metric m] [--threshold t] [--json]
import { readFileSync } from "node:fs";
import path from "node:path";
import { compareRuns, parseJsonl } from "../packages/core/src/index.ts";

const args = process.argv.slice(2);
const files = args.filter((x, i) => !x.startsWith("--") && !(args[i - 1] ?? "").match(/^--(metric|threshold)$/));
if (files.length !== 2) {
  console.error("usage: node scripts/compare-cli.ts A.jsonl B.jsonl [--metric name] [--threshold 0.05] [--json]");
  process.exit(2);
}
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const name = (f: string) => path.basename(f).replace(/\.jsonl?$/, "");
const t0 = performance.now();
const a = parseJsonl(readFileSync(files[0], "utf8"), name(files[0]));
const b = parseJsonl(readFileSync(files[1], "utf8"), name(files[1]));
const c = compareRuns(a, b, { primaryMetric: opt("metric"), threshold: Number(opt("threshold") ?? 0) });
const ms = performance.now() - t0;

if (args.includes("--json")) {
  console.log(JSON.stringify({ ...c, examples: undefined, elapsed_ms: Number(ms.toFixed(1)) }, null, 2));
  process.exit(0);
}
const f = (x: number) => (Number.isFinite(x) ? x.toFixed(3) : "-");
const s = (x: number) => (Number.isFinite(x) ? (x > 0 ? "+" : "") + x.toFixed(3) : "-");
console.log(`${c.runA} -> ${c.runB}: ${c.examples.length} paired, ${c.onlyInA.length} only in A, ${c.onlyInB.length} only in B (${ms.toFixed(1)} ms)\n`);
console.log("metric".padEnd(14), "A".padStart(8), "B".padStart(8), "delta".padStart(8), "95% CI".padStart(20), " sig  +/-");
for (const m of c.metrics)
  console.log(
    (m.metric + (m.higherIsBetter ? " ↑" : " ↓")).padEnd(14),
    f(m.meanA).padStart(8),
    f(m.meanB).padStart(8),
    s(m.delta).padStart(8),
    `[${s(m.ciLow)}, ${s(m.ciHigh)}]`.padStart(20),
    m.significant ? " yes " : " no  ",
    `${m.improved}/${m.regressed}`,
  );
console.log(`\nby category (${c.primaryMetric}, worst first):`);
for (const k of c.categories)
  console.log(
    "  " + k.category.padEnd(16),
    `n=${k.n}`.padEnd(6),
    `${f(k.meanA)} -> ${f(k.meanB)}`,
    s(k.delta).padStart(8),
    `[${s(k.ciLow)}, ${s(k.ciHigh)}]`,
    k.hiddenRegression ? " <- HIDDEN REGRESSION" : "",
  );
const regs = c.examples.filter((e) => e.status === "regressed");
console.log(`\n${regs.length} regressed examples, e.g. ${regs.slice(0, 5).map((e) => e.example_id).join(", ")}`);
