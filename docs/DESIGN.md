# Design notes

## Shape

```
packages/core   parse.ts  -> compare.ts -> diff.ts / stats.ts      (pure TypeScript, no deps)
apps/api        Express 5 + node:sqlite; imports core directly
apps/web        React 19 + Vite; imports the same core
```

Node runs the API's `.ts` files directly (built-in type stripping, Node >= 22.18), so there is no API build step and
the server and browser execute the same comparison code. The web app calls `POST /api/compare`; if the API is
unreachable, or in the static GitHub Pages build (`VITE_STATIC=1`), it runs `compareRuns` in the browser instead.

## How the numbers are computed

- **Pairing.** Runs are joined on `example_id`. Only paired examples enter any statistic; ids present in one run
  only are counted and listed (`onlyInA`, `onlyInB`), never silently averaged in.
- **Metric delta.** For each metric present in both files: mean of A, mean of B and the mean paired difference
  (B − A) over examples that have it in both runs.
- **Confidence interval.** Percentile bootstrap (1,000 resamples by default, seeded PRNG so a comparison is
  reproducible) of the mean paired difference. A delta is marked significant when the 95% interval excludes 0;
  otherwise the UI shows `(ns)`. Paired resampling matters: runs on the same examples are correlated, so an
  unpaired test would be too conservative.
- **Per-example status.** Using the primary metric and its direction, an example is *improved* if it moved by more
  than the noise threshold in the good direction, *regressed* if it moved by more than the threshold in the bad
  direction, else *unchanged*. The threshold defaults to 0 and is set in the UI.
- **Per-category.** The same delta and bootstrap CI per category on the primary metric, sorted worst first. A
  category is flagged **hidden regression** when its CI is entirely on the bad side while the overall CI is not;
  this is the case where an aggregate number looks fine and one slice broke.
- **Output diff.** Token-level LCS diff where tokens are words, whitespace runs and single punctuation marks, so
  compact JSON and code diff at a useful granularity. Above 3,000 tokens per side it falls back to showing the whole
  output as replaced, to keep the O(n·m) table bounded.

## Storage

SQLite via `node:sqlite` (no native module to build). Two tables: `comparisons` (the full result as JSON plus a
few summary columns, addressed by a random 8-char id for share links) and `feedback` (message, optional email and
1-5 rating, the comparison id and page it came from, app version). Feedback has a honeypot field and a per-IP rate
limit; listing it requires `ADMIN_TOKEN`.

## Decisions and alternatives

| decision | chosen | rejected, and why |
|---|---|---|
| where comparison runs | shared core, server first with browser fallback | server only (no static demo possible); browser only (no share links or stored feedback) |
| significance | paired bootstrap CI | t-test (metrics like exact match are binary and skewed); no test (small runs show noise as regressions) |
| API runtime | Node type stripping | tsc/tsx build step (one more moving part for a small service) |
| DB | node:sqlite | better-sqlite3 (native build in Docker/CI), Postgres (overkill for one table of feedback) |
| uploads | JSON body with file text, 25 MB limit | multipart (needs a parser dependency; the browser already has the text) |

## Limits

- Everything is held in memory; around 50k examples per run (12 MB files) parse and compare in about 1 s on an
  M-series Mac (see RESULTS.md). Much larger runs would need streaming parsing and server-side pagination.
- The stored comparison includes all outputs, so share links expose whatever was uploaded. There is no auth.
