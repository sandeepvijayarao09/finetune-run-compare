// Times parse + compare (with 1000 bootstrap resamples) on synthetic runs of increasing size, and the
// HTTP round trip through the real API for one size. Usage: node scripts/bench.ts
import type { AddressInfo } from "node:net";
import { compareRuns, mulberry32, parseJsonl } from "../packages/core/src/index.ts";
import { createApp } from "../apps/api/src/app.ts";
import { Store } from "../apps/api/src/db.ts";

function makeRun(run: string, n: number, seed: number): string {
  const r = mulberry32(seed);
  const out: string[] = [];
  for (let i = 0; i < n; i++)
    out.push(
      JSON.stringify({
        run_id: run,
        example_id: `ex-${i}`,
        category: `cat-${i % 12}`,
        input: `question ${i} about topic ${i % 97}`,
        output: `the answer to question ${i} is ${Math.floor(r() * 100)} because of reason ${i % 13}`,
        metrics: { exact_match: r() < 0.6 ? 1 : 0, rouge_l: Number(r().toFixed(4)), judge_score: Number((r() * 10).toFixed(2)), latency_ms: Math.round(300 + r() * 200) },
      }),
    );
  return out.join("\n");
}

const rows: string[] = [];
for (const n of [1_000, 10_000, 50_000]) {
  const a = makeRun("a", n, 1);
  const b = makeRun("b", n, 2);
  const times: number[] = [];
  for (let k = 0; k < 3; k++) {
    const t0 = performance.now();
    compareRuns(parseJsonl(a), parseJsonl(b));
    times.push(performance.now() - t0);
  }
  times.sort((x, y) => x - y);
  rows.push(`| ${n.toLocaleString("en-US")} | ${(a.length / 1e6).toFixed(1)} MB | ${times[1].toFixed(0)} ms |`);
}

const app = createApp({ store: new Store(":memory:") });
const server = app.listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/compare`;
const a = makeRun("a", 10_000, 1);
const b = makeRun("b", 10_000, 2);
const http: number[] = [];
for (let k = 0; k < 3; k++) {
  const t0 = performance.now();
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ a, b }) });
  await res.json();
  http.push(performance.now() - t0);
}
server.close();
http.sort((x, y) => x - y);

console.log("| examples per run | file size (each) | parse + compare (median of 3) |\n|---:|---:|---:|");
console.log(rows.join("\n"));
console.log(`\nPOST /api/compare, 10,000 examples per run, incl. SQLite save + JSON response: ${http[1].toFixed(0)} ms (median of 3)`);
console.log(`node ${process.version}, ${process.platform}/${process.arch}`);
