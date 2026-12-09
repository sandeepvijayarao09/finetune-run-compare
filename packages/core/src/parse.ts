import type { EvalRecord, ParseIssue, ParsedRun } from "./types.ts";

const ID_KEYS = ["example_id", "id", "idx", "sample_id", "doc_id"];
const OUTPUT_KEYS = ["output", "prediction", "completion", "response", "model_output"];
const METRIC_KEYS = ["metrics", "scores"];
const INPUT_KEYS = ["input", "prompt", "question"];
const REF_KEYS = ["reference", "target", "answer", "expected"];

export const MAX_LINES = 200_000;

function pick(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) if (obj[k] !== undefined && obj[k] !== null) return obj[k];
  return undefined;
}

function asText(v: unknown): string | undefined {
  if (v === undefined) return undefined;
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}

/**
 * Parse an eval results JSONL file. Bad lines are reported as issues and skipped rather than failing
 * the whole file, so one malformed row never hides the rest of a run.
 */
export function parseJsonl(text: string, fallbackRunId = "run"): ParsedRun {
  const issues: ParseIssue[] = [];
  const records: EvalRecord[] = [];
  const seen = new Set<string>();
  const metricNames = new Set<string>();
  let runId: string | undefined;
  let rejected = 0;

  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (lines.length > MAX_LINES) {
    issues.push({ line: 0, message: `file has ${lines.length} lines; only the first ${MAX_LINES} are read` });
  }
  const reject = (line: number, message: string) => {
    issues.push({ line, message });
    rejected++;
  };

  for (let i = 0; i < Math.min(lines.length, MAX_LINES); i++) {
    const raw = lines[i].trim();
    const ln = i + 1;
    if (!raw) continue;
    let obj: unknown;
    try {
      obj = JSON.parse(raw);
    } catch {
      reject(ln, "not valid JSON");
      continue;
    }
    if (typeof obj !== "object" || obj === null || Array.isArray(obj)) {
      reject(ln, "line is not a JSON object");
      continue;
    }
    const o = obj as Record<string, unknown>;

    const idRaw = pick(o, ID_KEYS);
    if (idRaw === undefined || (typeof idRaw !== "string" && typeof idRaw !== "number")) {
      reject(ln, "missing example_id");
      continue;
    }
    const example_id = String(idRaw);
    if (seen.has(example_id)) {
      reject(ln, `duplicate example_id "${example_id}" (first one kept)`);
      continue;
    }

    const mRaw = pick(o, METRIC_KEYS);
    if (typeof mRaw !== "object" || mRaw === null || Array.isArray(mRaw)) {
      reject(ln, "missing metrics object");
      continue;
    }
    const metrics: Record<string, number> = {};
    for (const [k, v] of Object.entries(mRaw as Record<string, unknown>)) {
      if (typeof v === "boolean") metrics[k] = v ? 1 : 0;
      else if (typeof v === "number" && Number.isFinite(v)) metrics[k] = v;
      else issues.push({ line: ln, message: `metric "${k}" is not a finite number; ignored` });
    }
    if (Object.keys(metrics).length === 0) {
      reject(ln, "no numeric metrics");
      continue;
    }

    const rid = typeof o.run_id === "string" ? o.run_id : undefined;
    if (rid !== undefined) {
      if (runId === undefined) runId = rid;
      else if (rid !== runId) issues.push({ line: ln, message: `run_id "${rid}" differs from "${runId}"` });
    }

    const cat = o.category ?? o.subset ?? o.task;
    seen.add(example_id);
    Object.keys(metrics).forEach((m) => metricNames.add(m));
    records.push({
      run_id: rid ?? runId ?? fallbackRunId,
      example_id,
      category: typeof cat === "string" && cat ? cat : "uncategorized",
      input: asText(pick(o, INPUT_KEYS)),
      reference: asText(pick(o, REF_KEYS)),
      output: asText(pick(o, OUTPUT_KEYS)) ?? "",
      metrics,
    });
  }

  if (records.length === 0) issues.push({ line: 0, message: "no valid records found" });
  return { runId: runId ?? fallbackRunId, records, issues, metricNames: [...metricNames].sort(), rejected };
}
