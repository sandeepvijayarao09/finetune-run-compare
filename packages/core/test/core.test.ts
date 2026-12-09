import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { bootstrapMeanCI, compareRuns, parseJsonl, wordDiff } from "../src/index.ts";

const rec = (id: string, m: Record<string, number>, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ run_id: "r", example_id: id, output: `out ${id}`, metrics: m, ...extra });

describe("parseJsonl", () => {
  it("parses valid lines and the documented aliases", () => {
    const text = [
      rec("1", { acc: 1 }, { category: "math" }),
      JSON.stringify({ id: 2, prediction: "x", scores: { acc: true }, prompt: "p", target: "t" }),
      "",
    ].join("\n");
    const r = parseJsonl(text, "fallback");
    expect(r.records).toHaveLength(2);
    expect(r.runId).toBe("r");
    expect(r.records[1]).toMatchObject({ example_id: "2", output: "x", input: "p", reference: "t", category: "uncategorized" });
    expect(r.records[1].metrics.acc).toBe(1); // boolean -> 1
    expect(r.issues).toHaveLength(0);
  });

  it("reports bad lines with line numbers instead of failing the file", () => {
    const text = ["{not json", rec("1", { acc: 1 }), JSON.stringify({ output: "no id", metrics: { acc: 1 } }), rec("1", { acc: 0 }), JSON.stringify({ id: "3", metrics: {} }), "[1,2]"].join("\n");
    const r = parseJsonl(text);
    expect(r.records.map((x) => x.example_id)).toEqual(["1"]);
    expect(r.rejected).toBe(5);
    expect(r.issues.map((i) => i.line)).toEqual([1, 3, 4, 5, 6]);
    expect(r.issues[2].message).toMatch(/duplicate/);
  });

  it("drops non-numeric metrics with a warning but keeps the record", () => {
    const r = parseJsonl(rec("1", { acc: 1, note: "x" as unknown as number, nan: NaN }));
    expect(r.records[0].metrics).toEqual({ acc: 1 });
    expect(r.issues.some((i) => i.message.includes('"note"'))).toBe(true);
    expect(r.issues.some((i) => i.message.includes('"nan"'))).toBe(true); // NaN serialises to null
  });

  it("flags mixed run ids and empty files", () => {
    const mixed = parseJsonl([rec("1", { a: 1 }), JSON.stringify({ run_id: "other", example_id: "2", metrics: { a: 1 } })].join("\n"));
    expect(mixed.issues[0].message).toMatch(/differs/);
    expect(parseJsonl("\n\n").issues[0].message).toMatch(/no valid records/);
  });

  it("handles a BOM and CRLF line endings", () => {
    const r = parseJsonl("\uFEFF" + rec("1", { a: 1 }) + "\r\n" + rec("2", { a: 0 }) + "\r\n");
    expect(r.records).toHaveLength(2);
  });
});

describe("compareRuns", () => {
  const A = parseJsonl([rec("1", { acc: 1, loss: 0.5 }, { category: "x" }), rec("2", { acc: 0, loss: 0.9 }, { category: "x" }), rec("3", { acc: 1, loss: 0.2 }, { category: "y" }), rec("only-a", { acc: 1, loss: 0 })].join("\n"), "A");
  const B = parseJsonl([rec("1", { acc: 0, loss: 0.7 }, { category: "x" }), rec("2", { acc: 1, loss: 0.4 }, { category: "x" }), rec("3", { acc: 1, loss: 0.2 }, { category: "y" }), rec("only-b", { acc: 0, loss: 1 })].join("\n"), "B");

  it("pairs on example_id and lists unpaired ids", () => {
    const c = compareRuns(A, B);
    expect(c.examples.map((e) => e.example_id)).toEqual(["1", "2", "3"]);
    expect(c.onlyInA).toEqual(["only-a"]);
    expect(c.onlyInB).toEqual(["only-b"]);
  });

  it("computes means and deltas on paired examples only", () => {
    const c = compareRuns(A, B, { bootstrap: 0 });
    const acc = c.metrics.find((m) => m.metric === "acc")!;
    expect(acc.meanA).toBeCloseTo(2 / 3);
    expect(acc.meanB).toBeCloseTo(2 / 3);
    expect(acc.delta).toBeCloseTo(0);
    expect([acc.improved, acc.regressed, acc.unchanged]).toEqual([1, 1, 1]);
  });

  it("treats loss-like metrics as lower-is-better", () => {
    const c = compareRuns(A, B, { primaryMetric: "loss" });
    const loss = c.metrics.find((m) => m.metric === "loss")!;
    expect(loss.higherIsBetter).toBe(false);
    const byId = Object.fromEntries(c.examples.map((e) => [e.example_id, e.status]));
    expect(byId).toEqual({ "1": "regressed", "2": "improved", "3": "unchanged" });
    // explicit override wins over the name heuristic
    const c2 = compareRuns(A, B, { primaryMetric: "loss", lowerIsBetter: [] });
    expect(c2.examples[0].status).toBe("improved");
  });

  it("applies the noise threshold", () => {
    const c = compareRuns(A, B, { primaryMetric: "loss", threshold: 0.3 });
    expect(c.examples.map((e) => e.status)).toEqual(["unchanged", "improved", "unchanged"]);
  });

  it("falls back to a shared metric if the requested primary is missing", () => {
    expect(compareRuns(A, B, { primaryMetric: "nope" }).primaryMetric).toBe("acc");
  });

  it("is deterministic for a given seed", () => {
    expect(compareRuns(A, B)).toEqual(compareRuns(A, B));
  });

  it("flags a category that regresses significantly while the overall metric does not", () => {
    const lines = (run: string, f: (cat: string, i: number) => number) => {
      const out: string[] = [];
      for (const cat of ["good", "bad"]) for (let i = 0; i < 30; i++) out.push(JSON.stringify({ run_id: run, example_id: `${cat}-${i}`, category: cat, output: "", metrics: { acc: f(cat, i) } }));
      return parseJsonl(out.join("\n"));
    };
    const a = lines("a", (cat, i) => (cat === "good" ? (i < 10 ? 1 : 0) : i < 25 ? 1 : 0));
    const b = lines("b", (cat, i) => (cat === "good" ? (i < 25 ? 1 : 0) : i < 10 ? 1 : 0));
    const c = compareRuns(a, b);
    const bad = c.categories.find((k) => k.category === "bad")!;
    expect(c.categories[0].category).toBe("bad"); // worst first
    expect(bad.delta).toBeCloseTo(-0.5);
    expect(bad.hiddenRegression).toBe(true);
    expect(c.categories.find((k) => k.category === "good")!.hiddenRegression).toBe(false);
  });

  it("finds the planted extraction regression in the sample files", () => {
    const dir = path.resolve(import.meta.dirname, "../../../apps/web/public/samples");
    const a = parseJsonl(readFileSync(path.join(dir, "sft-v1.jsonl"), "utf8"));
    const b = parseJsonl(readFileSync(path.join(dir, "sft-v2.jsonl"), "utf8"));
    const c = compareRuns(a, b);
    expect(c.examples).toHaveLength(240);
    const ex = c.categories.find((k) => k.category === "extraction")!;
    expect(ex.delta).toBeLessThan(-0.1);
    expect(ex.hiddenRegression).toBe(true);
  });
});

describe("bootstrapMeanCI", () => {
  it("brackets the mean and excludes 0 for a clear shift", () => {
    const d = Array.from({ length: 200 }, (_, i) => 0.5 + ((i % 7) - 3) * 0.1);
    const [lo, hi] = bootstrapMeanCI(d, 2000, 1);
    expect(lo).toBeLessThan(0.5);
    expect(hi).toBeGreaterThan(0.5);
    expect(lo).toBeGreaterThan(0);
  });
  it("covers 0 for pure noise", () => {
    const d = Array.from({ length: 100 }, (_, i) => (i % 2 ? 1 : -1));
    const [lo, hi] = bootstrapMeanCI(d, 2000, 1);
    expect(lo).toBeLessThan(0);
    expect(hi).toBeGreaterThan(0);
  });
});

describe("wordDiff", () => {
  const rebuild = (ops: ReturnType<typeof wordDiff>, side: "a" | "b") =>
    ops.filter((o) => o.op === "eq" || o.op === (side === "a" ? "del" : "ins")).map((o) => o.text).join("");

  it("round-trips both sides", () => {
    const pairs = [
      ["the cat sat on the mat", "the dog sat on a mat"],
      ["", "new text"],
      ["old text", ""],
      ["same", "same"],
      ["line one\nline two", "line one\nline 2\nline three"],
    ];
    for (const [a, b] of pairs) {
      const ops = wordDiff(a, b);
      expect(rebuild(ops, "a")).toBe(a);
      expect(rebuild(ops, "b")).toBe(b);
    }
  });

  it("marks only the changed words", () => {
    const ops = wordDiff("the cat sat", "the dog sat");
    expect(ops.filter((o) => o.op !== "eq").map((o) => o.text)).toEqual(["cat", "dog"]);
  });

  it("diffs inside compact JSON", () => {
    const ops = wordDiff('{"staff":27}', '{"staff":"27"}');
    expect(ops.filter((o) => o.op === "del")).toEqual([]);
    expect(ops.filter((o) => o.op === "ins").map((o) => o.text).join("")).toBe('""');
  });

  it("falls back to replace for very long inputs", () => {
    const a = Array.from({ length: 4000 }, (_, i) => `w${i}`).join(" ");
    const b = Array.from({ length: 4000 }, (_, i) => `v${i}`).join(" ");
    const ops = wordDiff(a, b);
    expect(rebuild(ops, "a")).toBe(a);
    expect(rebuild(ops, "b")).toBe(b);
  });
});
