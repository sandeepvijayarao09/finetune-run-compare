import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import type { Comparison } from "../../../packages/core/src/index.ts";

export interface FeedbackInput {
  message: string;
  email?: string;
  rating?: number;
  comparisonId?: string;
  page?: string;
  appVersion?: string;
}

export interface FeedbackRow extends FeedbackInput {
  id: number;
  created: string;
}

export interface ComparisonMeta {
  id: string;
  created: string;
  runA: string;
  runB: string;
  primaryMetric: string;
  n: number;
  regressed: number;
}

export class Store {
  db: DatabaseSync;

  constructor(path = ":memory:") {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS comparisons (
        id TEXT PRIMARY KEY,
        created TEXT NOT NULL,
        run_a TEXT NOT NULL,
        run_b TEXT NOT NULL,
        primary_metric TEXT NOT NULL,
        n INTEGER NOT NULL,
        regressed INTEGER NOT NULL,
        body TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS feedback (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created TEXT NOT NULL,
        message TEXT NOT NULL,
        email TEXT,
        rating INTEGER,
        comparison_id TEXT,
        page TEXT,
        app_version TEXT
      );
    `);
  }

  saveComparison(c: Comparison): string {
    const id = randomBytes(6).toString("base64url");
    this.db
      .prepare(
        "INSERT INTO comparisons (id, created, run_a, run_b, primary_metric, n, regressed, body) VALUES (?,?,?,?,?,?,?,?)",
      )
      .run(
        id,
        new Date().toISOString(),
        c.runA,
        c.runB,
        c.primaryMetric,
        c.examples.length,
        c.examples.filter((e) => e.status === "regressed").length,
        JSON.stringify(c),
      );
    return id;
  }

  getComparison(id: string): Comparison | undefined {
    const row = this.db.prepare("SELECT body FROM comparisons WHERE id = ?").get(id) as { body: string } | undefined;
    return row ? (JSON.parse(row.body) as Comparison) : undefined;
  }

  listComparisons(limit = 20): ComparisonMeta[] {
    return this.db
      .prepare(
        `SELECT id, created, run_a AS runA, run_b AS runB, primary_metric AS primaryMetric, n, regressed
         FROM comparisons ORDER BY created DESC LIMIT ?`,
      )
      .all(limit) as unknown as ComparisonMeta[];
  }

  addFeedback(f: FeedbackInput): number {
    const r = this.db
      .prepare(
        "INSERT INTO feedback (created, message, email, rating, comparison_id, page, app_version) VALUES (?,?,?,?,?,?,?)",
      )
      .run(
        new Date().toISOString(),
        f.message,
        f.email ?? null,
        f.rating ?? null,
        f.comparisonId ?? null,
        f.page ?? null,
        f.appVersion ?? null,
      );
    return Number(r.lastInsertRowid);
  }

  listFeedback(): FeedbackRow[] {
    return this.db
      .prepare(
        `SELECT id, created, message, email, rating, comparison_id AS comparisonId, page, app_version AS appVersion
         FROM feedback ORDER BY id DESC`,
      )
      .all() as unknown as FeedbackRow[];
  }
}
