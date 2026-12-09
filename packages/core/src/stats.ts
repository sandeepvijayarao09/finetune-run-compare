/** Small deterministic PRNG so the same files always give the same confidence interval. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function mean(xs: number[]): number {
  if (xs.length === 0) return NaN;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

/** Percentile bootstrap 95% CI of the mean of paired differences. */
export function bootstrapMeanCI(diffs: number[], resamples = 1000, seed = 7): [number, number] {
  const n = diffs.length;
  if (n === 0) return [NaN, NaN];
  if (n === 1 || resamples <= 0) return [diffs[0], diffs[0]];
  const rand = mulberry32(seed);
  const means = new Float64Array(resamples);
  for (let r = 0; r < resamples; r++) {
    let s = 0;
    for (let k = 0; k < n; k++) s += diffs[(rand() * n) | 0];
    means[r] = s / n;
  }
  means.sort();
  const lo = means[Math.floor(0.025 * (resamples - 1))];
  const hi = means[Math.ceil(0.975 * (resamples - 1))];
  return [lo, hi];
}
