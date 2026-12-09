import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createApp } from "../src/app.ts";
import { Store } from "../src/db.ts";

let server: Server;
let base = "";
const store = new Store(":memory:");

beforeAll(async () => {
  const app = createApp({ store, adminToken: "secret", feedbackPerMinute: 3, bodyLimit: "200kb" });
  await new Promise<void>((r) => {
    server = app.listen(0, "127.0.0.1", () => r());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const post = (p: string, body: unknown, raw = false) =>
  fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: raw ? (body as string) : JSON.stringify(body) });

const line = (id: string, acc: number, cat = "c") => JSON.stringify({ run_id: "r", example_id: id, category: cat, output: `o${acc}`, metrics: { acc } });

describe("POST /api/compare", () => {
  it("compares two files and stores a shareable comparison", async () => {
    const res = await post("/api/compare", { a: [line("1", 1), line("2", 0)].join("\n"), b: [line("1", 0), line("2", 0)].join("\n"), nameA: "base", nameB: "cand" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.id).toMatch(/^[\w-]{8}$/);
    expect(body.comparison.metrics[0]).toMatchObject({ metric: "acc", meanA: 0.5, meanB: 0, regressed: 1 });

    const got = await fetch(`${base}/api/comparisons/${body.id}`).then((r) => r.json());
    expect(got.comparison).toEqual(body.comparison);
    const list = await fetch(`${base}/api/comparisons`).then((r) => r.json());
    expect(list[0]).toMatchObject({ id: body.id, primaryMetric: "acc", n: 2, regressed: 1 });
  });

  it("does not store when save=false", async () => {
    const body = await post("/api/compare", { a: line("1", 1), b: line("1", 1), save: false }).then((r) => r.json());
    expect(body.id).toBeUndefined();
  });

  it("passes options through", async () => {
    const body = await post("/api/compare", { a: line("1", 0.5), b: line("1", 0.55), options: { threshold: 0.1 } }).then((r) => r.json());
    expect(body.comparison.examples[0].status).toBe("unchanged");
  });

  it("rejects bad input with useful errors", async () => {
    expect((await post("/api/compare", { a: 1 })).status).toBe(400);
    const r = await post("/api/compare", { a: "garbage", b: line("1", 1) });
    expect(r.status).toBe(422);
    expect((await r.json()).issues.a[0].message).toMatch(/not valid JSON/);
    expect((await post("/api/compare", "{oops", true)).status).toBe(400);
    expect((await post("/api/compare", { a: "x".repeat(300_000), b: "" })).status).toBe(413);
    expect((await fetch(`${base}/api/comparisons/nope`)).status).toBe(404);
  });
});

describe("feedback", () => {
  it("stores feedback and validates it", async () => {
    expect((await post("/api/feedback", { message: "  " })).status).toBe(400);
    expect((await post("/api/feedback", { message: "hi", rating: 9 })).status).toBe(400);
    expect((await post("/api/feedback", { message: "hi", email: "nope" })).status).toBe(400);
    const ok = await post("/api/feedback", { message: "Please add a per-category filter", rating: 4, email: "a@b.co", comparisonId: "abc" });
    expect(ok.status).toBe(201);
    // honeypot: accepted silently, not stored
    expect((await post("/api/feedback", { message: "spam", website: "http://x" })).status).toBe(204);
    const rows = store.listFeedback();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ message: "Please add a per-category filter", rating: 4, email: "a@b.co", comparisonId: "abc" });
  });

  it("rate-limits per IP", async () => {
    // 3/min limit; one stored above already
    expect((await post("/api/feedback", { message: "2" })).status).toBe(201);
    expect((await post("/api/feedback", { message: "3" })).status).toBe(201);
    expect((await post("/api/feedback", { message: "4" })).status).toBe(429);
  });

  it("lists feedback only with the admin token", async () => {
    expect((await fetch(`${base}/api/feedback`)).status).toBe(403);
    const rows = await fetch(`${base}/api/feedback?token=secret`).then((r) => r.json());
    expect(rows.length).toBe(3);
  });
});
