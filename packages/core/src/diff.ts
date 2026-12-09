import type { DiffOp } from "./types.ts";

/** Above this many tokens per side the O(n*m) LCS is skipped and the outputs are shown as replaced. */
export const MAX_DIFF_TOKENS = 3000;

function tokenize(s: string): string[] {
  // words, whitespace runs and single punctuation marks, so compact JSON / code diffs stay fine-grained
  return s.split(/(\s+|[{}[\]()<>,:;"'`.!?=+\-*/\\|])/).filter((t) => t.length > 0);
}

function push(ops: DiffOp[], op: DiffOp["op"], text: string) {
  const last = ops[ops.length - 1];
  if (last && last.op === op) last.text += text;
  else ops.push({ op, text });
}

/** Word-level diff (LCS over whitespace-preserving tokens). Concatenating eq+del gives a, eq+ins gives b. */
export function wordDiff(a: string, b: string): DiffOp[] {
  if (a === b) return a ? [{ op: "eq", text: a }] : [];
  const x = tokenize(a);
  const y = tokenize(b);
  // trim common prefix / suffix to keep the table small
  let pre = 0;
  while (pre < x.length && pre < y.length && x[pre] === y[pre]) pre++;
  let suf = 0;
  while (suf < x.length - pre && suf < y.length - pre && x[x.length - 1 - suf] === y[y.length - 1 - suf]) suf++;
  const xs = x.slice(pre, x.length - suf);
  const ys = y.slice(pre, y.length - suf);
  const ops: DiffOp[] = [];
  if (pre) push(ops, "eq", x.slice(0, pre).join(""));

  if (xs.length > MAX_DIFF_TOKENS || ys.length > MAX_DIFF_TOKENS) {
    if (xs.length) push(ops, "del", xs.join(""));
    if (ys.length) push(ops, "ins", ys.join(""));
  } else {
    const n = xs.length;
    const m = ys.length;
    // dp[i][j] = LCS length of xs[i:] and ys[j:]
    const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--)
        dp[i][j] = xs[i] === ys[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (xs[i] === ys[j]) {
        push(ops, "eq", xs[i]);
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) push(ops, "del", xs[i++]);
      else push(ops, "ins", ys[j++]);
    }
    while (i < n) push(ops, "del", xs[i++]);
    while (j < m) push(ops, "ins", ys[j++]);
  }
  if (suf) push(ops, "eq", x.slice(x.length - suf).join(""));
  return ops;
}
