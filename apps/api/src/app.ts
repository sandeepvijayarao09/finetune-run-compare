import express, { type Request, type Response, type NextFunction } from "express";
import { existsSync } from "node:fs";
import path from "node:path";
import { compareRuns, parseJsonl, type CompareOptions } from "../../../packages/core/src/index.ts";
import { Store } from "./db.ts";

export interface AppConfig {
  store: Store;
  /** directory with the built web app to serve at / (optional) */
  webDist?: string;
  /** if set, GET /api/feedback requires ?token=<adminToken>; if unset that route is disabled */
  adminToken?: string;
  /** max feedback posts per IP per minute */
  feedbackPerMinute?: number;
  bodyLimit?: string;
}

const MAX_FEEDBACK_CHARS = 4000;

function cleanOptions(raw: unknown): CompareOptions {
  if (typeof raw !== "object" || raw === null) return {};
  const o = raw as Record<string, unknown>;
  const out: CompareOptions = {};
  if (typeof o.primaryMetric === "string") out.primaryMetric = o.primaryMetric;
  if (typeof o.threshold === "number" && Number.isFinite(o.threshold)) out.threshold = o.threshold;
  if (Array.isArray(o.lowerIsBetter)) out.lowerIsBetter = o.lowerIsBetter.filter((x) => typeof x === "string");
  if (typeof o.bootstrap === "number") out.bootstrap = Math.min(Math.max(0, Math.floor(o.bootstrap)), 5000);
  return out;
}

export function createApp(cfg: AppConfig) {
  const app = express();
  const { store } = cfg;
  app.disable("x-powered-by");
  app.use(express.json({ limit: cfg.bodyLimit ?? "25mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  /** Body: { a: <jsonl text>, b: <jsonl text>, nameA?, nameB?, options?, save? } */
  app.post("/api/compare", (req, res) => {
    const { a, b, nameA, nameB, options, save } = req.body ?? {};
    if (typeof a !== "string" || typeof b !== "string") {
      res.status(400).json({ error: "body must have string fields a and b (JSONL file contents)" });
      return;
    }
    const runA = parseJsonl(a, typeof nameA === "string" && nameA ? nameA : "run A");
    const runB = parseJsonl(b, typeof nameB === "string" && nameB ? nameB : "run B");
    if (runA.records.length === 0 || runB.records.length === 0) {
      res.status(422).json({ error: "a file has no valid records", issues: { a: runA.issues, b: runB.issues } });
      return;
    }
    const comparison = compareRuns(runA, runB, cleanOptions(options));
    const id = save === false ? undefined : store.saveComparison(comparison);
    res.json({ id, comparison });
  });

  app.get("/api/comparisons", (_req, res) => {
    res.json(store.listComparisons());
  });

  app.get("/api/comparisons/:id", (req, res) => {
    const c = store.getComparison(req.params.id);
    if (!c) {
      res.status(404).json({ error: "not found" });
      return;
    }
    res.json({ id: req.params.id, comparison: c });
  });

  const hits = new Map<string, number[]>();
  const perMin = cfg.feedbackPerMinute ?? 10;
  app.post("/api/feedback", (req, res) => {
    const ip = req.ip ?? "?";
    const now = Date.now();
    const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= perMin) {
      res.status(429).json({ error: "too many submissions; try again in a minute" });
      return;
    }
    const { message, email, rating, comparisonId, page, appVersion, website } = req.body ?? {};
    if (typeof website === "string" && website) {
      // honeypot field: bots fill it, people never see it
      res.status(204).end();
      return;
    }
    if (typeof message !== "string" || !message.trim()) {
      res.status(400).json({ error: "message is required" });
      return;
    }
    if (message.length > MAX_FEEDBACK_CHARS) {
      res.status(400).json({ error: `message is longer than ${MAX_FEEDBACK_CHARS} characters` });
      return;
    }
    if (email !== undefined && email !== "" && (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      res.status(400).json({ error: "email looks invalid" });
      return;
    }
    let r: number | undefined;
    if (rating !== undefined && rating !== null && rating !== "") {
      r = Number(rating);
      if (!Number.isInteger(r) || r < 1 || r > 5) {
        res.status(400).json({ error: "rating must be 1-5" });
        return;
      }
    }
    recent.push(now);
    hits.set(ip, recent);
    const id = store.addFeedback({
      message: message.trim(),
      email: email || undefined,
      rating: r,
      comparisonId: typeof comparisonId === "string" ? comparisonId.slice(0, 64) : undefined,
      page: typeof page === "string" ? page.slice(0, 200) : undefined,
      appVersion: typeof appVersion === "string" ? appVersion.slice(0, 32) : undefined,
    });
    res.status(201).json({ id });
  });

  app.get("/api/feedback", (req, res) => {
    if (!cfg.adminToken || req.query.token !== cfg.adminToken) {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    res.json(store.listFeedback());
  });

  if (cfg.webDist && existsSync(cfg.webDist)) {
    app.use(express.static(cfg.webDist));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(cfg.webDist!, "index.html")));
  }

  app.use((err: Error & { type?: string; status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    if (err.type === "entity.too.large") {
      res.status(413).json({ error: "upload too large" });
      return;
    }
    if (err.type === "entity.parse.failed") {
      res.status(400).json({ error: "request body is not valid JSON" });
      return;
    }
    console.error(err);
    res.status(500).json({ error: "internal error" });
  });

  return app;
}
