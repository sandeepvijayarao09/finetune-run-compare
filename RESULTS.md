# Results

Only numbers measured in this repo are listed. Machine: Apple M5 Pro, Node v26.3.0 (CI uses Node 24).

## Spec bullets

| spec bullet | status |
|---|---|
| Built and deployed a TypeScript and React web app for comparing finetuning eval runs, used by **<metric>** external ML practitioners | Built and deployed as a static demo on GitHub Pages (comparison runs in the browser). **External users: TBD (0 so far).** Not yet shared with any community; no usage numbers exist. |
| Shipped **<metric>** iterations driven by user feedback | **TBD (0).** v0.1.0 is the pre-feedback baseline; see CHANGELOG.md. |
| Implemented the full stack from JSONL parsing API to interactive React UI, with Vitest and Playwright test coverage | Done: 26 Vitest tests (parser, stats, diff, comparison, API incl. SQLite, validation, rate limit) and 2 Playwright tests (upload → category filter → diff → share link → feedback stored), all passing locally. |

## Sample comparison (synthetic data)

`npm run cli -- apps/web/public/samples/sft-v1.jsonl apps/web/public/samples/sft-v2.jsonl` on the bundled
synthetic runs (240 paired examples, built so one category regresses):

| metric | sft-v1 | sft-v2 | delta | 95% CI | significant |
|---|---:|---:|---:|---|---|
| exact_match ↑ | 0.604 | 0.583 | -0.021 | [-0.067, +0.025] | no |
| rouge_l ↑ | 0.822 | 0.846 | +0.024 | [+0.002, +0.050] | yes |
| judge_score ↑ | 6.414 | 6.416 | +0.002 | [-0.272, +0.272] | no |
| latency_ms ↓ | 436.3 | 492.0 | +55.7 | [+48.9, +62.5] | yes (worse) |

Overall exact match is flat (not significant), but the per-category view flags two **hidden regressions**:
extraction 0.825 → 0.600 (-0.225, CI [-0.375, -0.100]) and summarization 0.550 → 0.350 (-0.200, CI [-0.350, -0.050]),
while math and code each gained +0.100. 19 examples regressed and 14 improved on exact match. This shows the tool
working on a planted case; it is not evidence about any real model.

## Speed

`node scripts/bench.ts` (synthetic runs, 4 metrics, 12 categories, 1,000 bootstrap resamples per metric and category):

| examples per run | file size (each) | parse + compare (median of 3) |
|---:|---:|---:|
| 1,000 | 0.2 MB | 21 ms |
| 10,000 | 2.4 MB | 204 ms |
| 50,000 | 12.2 MB | 1,005 ms |

`POST /api/compare` with 10,000 examples per run, including the SQLite save and the JSON response: 237 ms (median of 3).
Raw output: `docs/bench-output.txt`.

## Deployment checks

- Docker image built locally; container answered `/api/health`, compared the sample files over HTTP (240 paired,
  extraction listed first) and served the web app.
- GitHub Pages build live at https://sandeepvijayarao.com/finetune-run-compare/; checked in a real browser after
  deploy: the sample comparison ran client-side (240 paired, extraction flagged as a hidden regression).
- GitHub Actions: typecheck, 26 Vitest + 2 Playwright tests, CLI run and a Docker build + HTTP smoke test all pass.
