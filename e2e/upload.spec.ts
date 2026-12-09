import { expect, test } from "@playwright/test";
import path from "node:path";

const samples = path.resolve(import.meta.dirname, "../apps/web/public/samples");

test("upload two runs, find the regressed category, inspect a diff, send feedback", async ({ page, request }) => {
  await page.goto("/");
  await page.getByTestId("file-a").setInputFiles(path.join(samples, "sft-v1.jsonl"));
  await page.getByTestId("file-b").setInputFiles(path.join(samples, "sft-v2.jsonl"));
  await page.getByTestId("compare").click();

  // summary
  await expect(page.getByTestId("summary-line")).toContainText("240 paired examples");
  const metrics = page.getByTestId("metric-table");
  await expect(metrics).toContainText("exact_match");
  await expect(metrics).toContainText("latency_ms");
  await expect(page).toHaveURL(/#\/c\/[\w-]+$/);

  // the planted regression is listed first and flagged
  const cats = page.getByTestId("category-table");
  await expect(cats.locator("tbody tr").first()).toContainText("extraction");
  await expect(cats.locator("tbody tr").first()).toContainText("hidden regression");

  // filter to extraction + regressed
  await page.getByLabel("filter extraction").check();
  await page.getByTestId("status-filter").selectOption("regressed");
  const rows = page.getByTestId("example-list").locator("button");
  const n = await rows.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) await expect(rows.nth(i)).toContainText("extraction");
  await expect(page.getByTestId("filtered-count")).toHaveText(`${n} shown`);

  // the diff shows the candidate's chatty preamble as inserted text
  await rows.first().click();
  const detail = page.getByTestId("example-detail");
  await expect(detail).toContainText("regressed");
  await expect(detail.locator("ins").first()).toContainText("Sure!");
  await expect(detail).toContainText('"27"');

  // share link reloads the same comparison from SQLite
  const url = page.url();
  await page.goto("about:blank");
  await page.goto(url);
  await expect(page.getByTestId("summary-line")).toContainText("240 paired examples");

  // feedback is stored by the API
  await page.getByTestId("open-feedback").click();
  const dlg = page.getByRole("dialog", { name: "Send feedback" });
  await dlg.getByRole("textbox", { name: "Feedback" }).fill("Would like to sort categories by number of regressions.");
  await dlg.getByRole("button", { name: "4", exact: true }).click();
  await dlg.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("feedback-done")).toContainText("saved");
  const rowsFb = await (await request.get("/api/feedback?token=e2e")).json();
  expect(rowsFb[0]).toMatchObject({ message: "Would like to sort categories by number of regressions.", rating: 4 });
  expect(rowsFb[0].comparisonId).toMatch(/[\w-]+/);
});

test("sample button works and bad files show an error", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("load-sample").click();
  await expect(page.getByTestId("summary-line")).toContainText("240 paired examples");

  await page.getByTestId("file-a").setInputFiles({ name: "broken.jsonl", mimeType: "application/json", buffer: Buffer.from("not json\n{also bad") });
  await page.getByTestId("compare").click();
  await expect(page.getByTestId("error")).toContainText("no valid records");
});
