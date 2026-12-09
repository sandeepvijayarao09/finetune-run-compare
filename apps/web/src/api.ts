import { compareRuns, parseJsonl, type Comparison, type CompareOptions } from "../../../packages/core/src/index.ts";

export const STATIC = import.meta.env.VITE_STATIC === "1";
export const APP_VERSION = "0.1.0";
export const REPO_URL = "https://github.com/sandeepvijayarao09/finetune-run-compare";

export interface RunFile {
  name: string;
  text: string;
}

export interface CompareResult {
  id?: string;
  comparison: Comparison;
  /** where the comparison was computed */
  via: "api" | "browser";
}

function localCompare(a: RunFile, b: RunFile, options: CompareOptions): CompareResult {
  const ra = parseJsonl(a.text, a.name);
  const rb = parseJsonl(b.text, b.name);
  if (ra.records.length === 0 || rb.records.length === 0) {
    const which = ra.records.length === 0 ? a.name : b.name;
    const issues = (ra.records.length === 0 ? ra : rb).issues.slice(0, 3).map((i) => `line ${i.line}: ${i.message}`);
    throw new Error(`${which} has no valid records. ${issues.join("; ")}`);
  }
  return { comparison: compareRuns(ra, rb, options), via: "browser" };
}

export async function runCompare(a: RunFile, b: RunFile, options: CompareOptions): Promise<CompareResult> {
  if (STATIC) return localCompare(a, b, options);
  let res: Response;
  try {
    res = await fetch("/api/compare", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ a: a.text, b: b.text, nameA: a.name, nameB: b.name, options }),
    });
  } catch {
    return localCompare(a, b, options); // API unreachable: same code, in the browser
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const issues = body.issues
      ? [...(body.issues.a ?? []), ...(body.issues.b ?? [])].slice(0, 3).map((i: { line: number; message: string }) => `line ${i.line}: ${i.message}`)
      : [];
    throw new Error([body.error ?? `request failed (${res.status})`, ...issues].join(". "));
  }
  return { id: body.id, comparison: body.comparison, via: "api" };
}

export async function loadShared(id: string): Promise<CompareResult> {
  const res = await fetch(`/api/comparisons/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`comparison ${id} not found`);
  const body = await res.json();
  return { id, comparison: body.comparison, via: "api" };
}

export interface Feedback {
  message: string;
  email?: string;
  rating?: number;
  comparisonId?: string;
  website?: string;
}

/** Returns "stored" when the API saved it, or a GitHub issue URL to open (static build). */
export async function sendFeedback(f: Feedback): Promise<{ stored: true } | { issueUrl: string }> {
  if (STATIC) {
    const body = `${f.message}\n\n---\nrating: ${f.rating ?? "-"} | app ${APP_VERSION} (static)`;
    const url = `${REPO_URL}/issues/new?labels=feedback&title=${encodeURIComponent("Feedback: " + f.message.slice(0, 60))}&body=${encodeURIComponent(body)}`;
    return { issueUrl: url };
  }
  const res = await fetch("/api/feedback", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...f, page: location.pathname + location.hash, appVersion: APP_VERSION }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `could not send feedback (${res.status})`);
  }
  return { stored: true };
}
