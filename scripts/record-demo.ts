// Records docs/demo.webm and docs/screenshot*.png against a real in-process server (in-memory SQLite).
// Needs `npm run build` first. Usage: node scripts/record-demo.ts
import { chromium } from "@playwright/test";
import { mkdirSync, readdirSync, renameSync, unlinkSync } from "node:fs";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { createApp } from "../apps/api/src/app.ts";
import { Store } from "../apps/api/src/db.ts";

const root = path.resolve(import.meta.dirname, "..");
const docs = path.join(root, "docs");
const vidDir = path.join(docs, ".video-tmp");
mkdirSync(vidDir, { recursive: true });

const app = createApp({ store: new Store(":memory:"), webDist: path.join(root, "apps/web/dist") });
const server = app.listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 }, recordVideo: { dir: vidDir, size: { width: 1360, height: 860 } } });
const page = await ctx.newPage();
const pause = (ms: number) => page.waitForTimeout(ms);

await page.goto(base);
await pause(800);
const samples = path.join(root, "apps/web/public/samples");
await page.getByTestId("file-a").setInputFiles(path.join(samples, "sft-v1.jsonl"));
await pause(400);
await page.getByTestId("file-b").setInputFiles(path.join(samples, "sft-v2.jsonl"));
await pause(400);
await page.getByTestId("compare").click();
await page.getByTestId("summary-line").waitFor();
await pause(1500);
await page.screenshot({ path: path.join(docs, "screenshot-summary.png"), fullPage: false });
await page.getByTestId("category-table").scrollIntoViewIfNeeded();
await pause(1200);
await page.getByLabel("filter extraction").check();
await pause(500);
await page.getByTestId("status-filter").selectOption("regressed");
await pause(500);
await page.getByTestId("example-list").scrollIntoViewIfNeeded();
await page.getByTestId("example-list").locator("button").first().click();
await pause(1800);
await page.screenshot({ path: path.join(docs, "screenshot-diff.png"), fullPage: false });
await page.getByLabel("filter extraction").uncheck();
await page.getByLabel("filter summarization").check();
await page.getByTestId("example-list").locator("button").first().click();
await pause(1800);
await page.getByTestId("open-feedback").click();
await pause(400);
await page.getByRole("textbox", { name: "Feedback" }).pressSequentially("Category filter is exactly what I needed.", { delay: 25 });
await pause(800);

await ctx.close(); // flushes the video
await browser.close();
server.close();

const vids = readdirSync(vidDir).filter((f) => f.endsWith(".webm"));
if (vids.length) renameSync(path.join(vidDir, vids[0]), path.join(docs, "demo.webm"));
for (const f of readdirSync(vidDir)) unlinkSync(path.join(vidDir, f));
console.log("wrote docs/demo.webm, docs/screenshot-summary.png, docs/screenshot-diff.png");
