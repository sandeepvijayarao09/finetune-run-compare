import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import type { ExampleDiff } from "../../../packages/core/src/index.ts";
import { loadShared, runCompare, STATIC, REPO_URL, type CompareResult, type RunFile } from "./api.ts";
import { CategoryTable, MetricTable } from "./components/Tables.tsx";
import { ExampleDetail, ExampleList } from "./components/Examples.tsx";
import { FeedbackForm } from "./components/FeedbackForm.tsx";

type StatusFilter = "all" | "regressed" | "improved" | "unchanged" | "changed";
const PAGE = 200;

function FilePick({ label, file, onFile, testId }: { label: string; file?: RunFile; onFile: (f: RunFile) => void; testId: string }) {
  async function onChange(ev: ChangeEvent<HTMLInputElement>) {
    const f = ev.target.files?.[0];
    if (f) onFile({ name: f.name.replace(/\.jsonl?$/i, ""), text: await f.text() });
  }
  return (
    <label className="filepick">
      <span className="fplabel">{label}</span>
      <input type="file" accept=".jsonl,.json,.txt" onChange={onChange} data-testid={testId} />
      <span className="muted">{file ? `${file.name} · ${file.text.split("\n").filter(Boolean).length} lines` : "JSONL eval results"}</span>
    </label>
  );
}

export default function App() {
  const [a, setA] = useState<RunFile>();
  const [b, setB] = useState<RunFile>();
  const [primary, setPrimary] = useState("");
  const [threshold, setThreshold] = useState(0);
  const [result, setResult] = useState<CompareResult>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [cats, setCats] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string>();
  const [limit, setLimit] = useState(PAGE);
  const [feedback, setFeedback] = useState(false);

  // shared link: #/c/<id>
  useEffect(() => {
    const m = location.hash.match(/^#\/c\/([\w-]+)/);
    if (m && !STATIC) {
      loadShared(m[1])
        .then((r) => {
          setResult(r);
          setPrimary(r.comparison.primaryMetric);
        })
        .catch((e) => setError(e.message));
    }
  }, []);

  async function compare(fa = a, fb = b, metric = primary, thr = threshold) {
    if (!fa || !fb) return;
    setBusy(true);
    setError("");
    try {
      const r = await runCompare(fa, fb, { primaryMetric: metric || undefined, threshold: thr });
      setResult(r);
      setPrimary(r.comparison.primaryMetric);
      setCats(new Set());
      setSelected(undefined);
      setLimit(PAGE);
      if (r.id) history.replaceState(null, "", `#/c/${r.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function loadSample() {
    const base = import.meta.env.BASE_URL;
    const [ta, tb] = await Promise.all([
      fetch(`${base}samples/sft-v1.jsonl`).then((r) => r.text()),
      fetch(`${base}samples/sft-v2.jsonl`).then((r) => r.text()),
    ]);
    const fa = { name: "sft-v1", text: ta };
    const fb = { name: "sft-v2", text: tb };
    setA(fa);
    setB(fb);
    await compare(fa, fb, "", threshold);
  }

  const c = result?.comparison;
  const filtered: ExampleDiff[] = useMemo(() => {
    if (!c) return [];
    const q = query.trim().toLowerCase();
    const hib = c.metrics.find((m) => m.metric === c.primaryMetric)?.higherIsBetter ?? true;
    return c.examples
      .filter((e) => cats.size === 0 || cats.has(e.category))
      .filter((e) => (status === "all" ? true : status === "changed" ? e.outputChanged : e.status === status))
      .filter(
        (e) =>
          !q ||
          e.example_id.toLowerCase().includes(q) ||
          e.outputA.toLowerCase().includes(q) ||
          e.outputB.toLowerCase().includes(q) ||
          (e.input ?? "").toLowerCase().includes(q),
      )
      .sort((x, y) => {
        const dx = x.deltas[c.primaryMetric] ?? 0;
        const dy = y.deltas[c.primaryMetric] ?? 0;
        return hib ? dx - dy : dy - dx; // worst first
      });
  }, [c, cats, status, query]);

  const current = filtered.find((e) => e.example_id === selected) ?? filtered[0];
  const sharedMetrics = c?.metrics.map((m) => m.metric) ?? [];

  function toggleCat(cat: string) {
    const next = new Set(cats);
    if (next.has(cat)) next.delete(cat);
    else next.add(cat);
    setCats(next);
    setLimit(PAGE);
  }

  return (
    <div className="app">
      <header>
        <div>
          <h1>Finetune Run Compare</h1>
          <p className="muted">
            Drop the eval results of two finetuning runs. See which metrics moved, which categories regressed, and how
            each output changed.
          </p>
        </div>
        <div className="headlinks">
          <a href={`${REPO_URL}/blob/main/docs/FORMAT.md`} target="_blank" rel="noopener">
            input format
          </a>
          <a href={REPO_URL} target="_blank" rel="noopener">
            GitHub
          </a>
          <button className="ghost" onClick={() => setFeedback(true)} data-testid="open-feedback">
            Feedback
          </button>
        </div>
      </header>

      <section className="card upload">
        <FilePick label="Baseline run (A)" file={a} onFile={setA} testId="file-a" />
        <FilePick label="Candidate run (B)" file={b} onFile={setB} testId="file-b" />
        <div className="opts">
          <label>
            primary metric
            <select value={primary} onChange={(e) => setPrimary(e.target.value)} disabled={!sharedMetrics.length}>
              {!sharedMetrics.length && <option value="">auto</option>}
              {sharedMetrics.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label title="per-example changes smaller than this count as unchanged">
            noise threshold
            <input type="number" step="0.01" min="0" value={threshold} onChange={(e) => setThreshold(Number(e.target.value) || 0)} />
          </label>
        </div>
        <div className="actions">
          <button onClick={() => compare()} disabled={!a || !b || busy} data-testid="compare">
            {busy ? "Comparing…" : result ? "Recompare" : "Compare"}
          </button>
          <button className="ghost" onClick={loadSample} disabled={busy} data-testid="load-sample">
            Try with sample runs
          </button>
        </div>
        {error && (
          <p className="err" data-testid="error">
            {error}
          </p>
        )}
      </section>

      {c && (
        <>
          <section className="card">
            <div className="sechead">
              <h2>
                {c.runA} → {c.runB}
              </h2>
              <span className="muted" data-testid="summary-line">
                {c.examples.length} paired examples · {c.examples.filter((e) => e.status === "regressed").length} regressed ·{" "}
                {c.examples.filter((e) => e.status === "improved").length} improved
                {c.onlyInA.length + c.onlyInB.length > 0 && ` · ${c.onlyInA.length} only in A, ${c.onlyInB.length} only in B`}
                {result?.id && (
                  <>
                    {" "}
                    · <a href={`#/c/${result.id}`}>share link</a>
                  </>
                )}
              </span>
            </div>
            <MetricTable c={c} />
            {(c.issues.a.length > 0 || c.issues.b.length > 0) && (
              <details className="issues">
                <summary>
                  {c.issues.a.length + c.issues.b.length} parse warnings
                </summary>
                <ul>
                  {c.issues.a.slice(0, 20).map((i, k) => (
                    <li key={"a" + k}>
                      {c.runA} line {i.line}: {i.message}
                    </li>
                  ))}
                  {c.issues.b.slice(0, 20).map((i, k) => (
                    <li key={"b" + k}>
                      {c.runB} line {i.line}: {i.message}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>

          <section className="card">
            <div className="sechead">
              <h2>By category</h2>
              <span className="muted">worst first · tick to filter the examples below</span>
            </div>
            <CategoryTable c={c} selected={cats} onToggle={toggleCat} />
          </section>

          <section className="card examples">
            <div className="sechead">
              <h2>Examples</h2>
              <div className="filters">
                <select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} data-testid="status-filter">
                  <option value="all">all</option>
                  <option value="regressed">regressed</option>
                  <option value="improved">improved</option>
                  <option value="unchanged">unchanged</option>
                  <option value="changed">output changed</option>
                </select>
                <input placeholder="search id or text" value={query} onChange={(e) => setQuery(e.target.value)} />
                <span className="muted" data-testid="filtered-count">
                  {filtered.length} shown
                </span>
              </div>
            </div>
            <div className="split">
              <div>
                <ExampleList
                  examples={filtered.slice(0, limit)}
                  selectedId={current?.example_id}
                  onSelect={setSelected}
                  primaryMetric={c.primaryMetric}
                />
                {filtered.length > limit && (
                  <button className="ghost more" onClick={() => setLimit(limit + PAGE)}>
                    show {Math.min(PAGE, filtered.length - limit)} more
                  </button>
                )}
              </div>
              {current ? <ExampleDetail e={current} runA={c.runA} runB={c.runB} /> : <p className="muted">No examples match.</p>}
            </div>
          </section>
        </>
      )}

      <footer className="muted">
        {STATIC ? "Static demo: files are compared in your browser and never uploaded." : "Files are sent to this server and stored with a share link."}{" "}
        v0.1.0
      </footer>
      {feedback && <FeedbackForm comparisonId={result?.id} onClose={() => setFeedback(false)} />}
    </div>
  );
}
