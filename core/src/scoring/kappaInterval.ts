/** A 95% bootstrap confidence interval for Cohen's kappa (FR-A5). */
export interface KappaInterval {
  lower: number;
  upper: number;
  /** How many resamples the percentiles come from: 1000, minus any resample where kappa was undefined. */
  resamples: number;
}

/** Resamples drawn for the interval. */
export const KAPPA_CI_RESAMPLES = 1000;
/** Fewer double-labeled tasks than this and the interval is reported as unavailable. */
export const KAPPA_CI_MIN_TASKS = 10;
/** Fixed, so the same labels always give the same interval. */
export const KAPPA_CI_SEED = 20261031;

/**
 * mulberry32: a tiny seeded generator. Returns numbers in [0, 1). The same seed
 * always gives the same sequence, which is why the interval is reproducible.
 */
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

/**
 * Cohen's kappa from counts: (p_o - p_e) / (1 - p_e).
 *
 * `agreed` is the number of tasks where the two labels agree, `n` the number of
 * tasks, and `crossProducts` the sum over categories of (Pass 1 count) * (Pass 2
 * count), so that p_e = crossProducts / n². Returns null when it is undefined:
 * no tasks, or chance agreement of 1 (everything in one category, 0/0). Kept as
 * an integer comparison so that case is detected exactly.
 */
export function cohensKappa(n: number, agreed: number, crossProducts: number): number | null {
  if (n === 0 || crossProducts === n * n) return null;
  return (agreed / n - crossProducts / (n * n)) / (1 - crossProducts / (n * n));
}

/**
 * The value at fraction `p` (0 to 1) of an ascending list, interpolating
 * linearly between the two nearest values. With 1 to m values, position is p * (m - 1).
 */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) throw new RangeError("percentile of an empty list");
  const position = p * (sorted.length - 1);
  const low = Math.floor(position);
  const high = Math.ceil(position);
  const a = sorted[low]!;
  const b = sorted[high]!;
  return a + (position - low) * (b - a);
}

export interface BootstrapOptions {
  /** Default 1000. */
  resamples?: number;
  /** Seed for the built-in generator. Default `KAPPA_CI_SEED`. */
  seed?: number;
  /** Replaces the seeded generator. For tests that script exactly which tasks are drawn. */
  random?: () => number;
}

/**
 * Bootstrap 95% confidence interval for kappa.
 *
 * `pairs` holds one [Pass 1 category, Pass 2 category] per task labeled in both
 * passes, as category numbers. Two labels agree when the numbers are equal.
 * Each resample draws as many pairs as there are tasks, with replacement, and
 * computes kappa the same way as the point estimate. Resamples where kappa is
 * undefined are skipped. The interval is the 2.5th and 97.5th percentiles of
 * the rest.
 *
 * Returns null, not a guess, when there are fewer than `KAPPA_CI_MIN_TASKS`
 * pairs or when fewer than half the resamples have a defined kappa.
 */
export function bootstrapKappaInterval(
  pairs: ReadonlyArray<readonly [number, number]>,
  options: BootstrapOptions = {},
): KappaInterval | null {
  const n = pairs.length;
  if (n < KAPPA_CI_MIN_TASKS) return null;

  const resamples = options.resamples ?? KAPPA_CI_RESAMPLES;
  const random = options.random ?? mulberry32(options.seed ?? KAPPA_CI_SEED);
  const categories = pairs.reduce((most, [a, b]) => Math.max(most, a, b), 0) + 1;
  const counts1 = new Array<number>(categories);
  const counts2 = new Array<number>(categories);

  const kappas: number[] = [];
  for (let r = 0; r < resamples; r++) {
    counts1.fill(0);
    counts2.fill(0);
    let agreed = 0;
    for (let i = 0; i < n; i++) {
      const [a, b] = pairs[Math.floor(random() * n)]!;
      counts1[a]!++;
      counts2[b]!++;
      if (a === b) agreed++;
    }
    let crossProducts = 0;
    for (let k = 0; k < categories; k++) crossProducts += counts1[k]! * counts2[k]!;
    const kappa = cohensKappa(n, agreed, crossProducts);
    if (kappa !== null) kappas.push(kappa);
  }

  if (kappas.length < resamples / 2) return null;
  kappas.sort((x, y) => x - y);
  return { lower: percentile(kappas, 0.025), upper: percentile(kappas, 0.975), resamples: kappas.length };
}
