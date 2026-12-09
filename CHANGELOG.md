# Changelog

Each release, and the user feedback that motivated it. Feedback comes from the in-app form (stored in the API's
SQLite `feedback` table) or, on the static demo, from GitHub issues labelled `feedback`.

## 0.1.0 (2026-12-09)

First public version. Built before any external feedback, so nothing here is feedback-driven yet.

- Upload two JSONL eval files (or try the bundled synthetic sample runs).
- Per-metric means, paired delta and bootstrap 95% CI, improved/regressed counts, direction inferred from the name.
- Per-category breakdown of the primary metric, worst first, with a "hidden regression" flag.
- Example list sorted worst first, filters by category, status, changed output and text search.
- Side-by-side output diff at word/punctuation level, with input, reference and per-metric deltas.
- Share links for comparisons stored in SQLite (server mode).
- In-app feedback form (server mode stores it; the static demo opens a prefilled GitHub issue).
- Vitest unit/API tests, Playwright upload-to-diff test, Dockerfile, CI, GitHub Pages deploy.

## Next

Feedback-driven releases will be listed here with the request that led to each change.
