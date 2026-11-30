import { describe, expect, it } from "vitest";
import { summaryToJson } from "../src/export";
import { describeKappaInterval } from "../src/session";
import {
  KAPPA_CI_MIN_TASKS,
  KAPPA_CI_RESAMPLES,
  bootstrapKappaInterval,
  cohensKappa,
  mulberry32,
  percentile,
  scoreAgreement,
  type AgreementReport,
} from "../src/scoring";
import type { Label } from "../src/types";
import { abType } from "./helpers";

/** "AA", "AB", ... into [Pass 1 category, Pass 2 category] numbers: A is 0, B is 1. */
const pairsOf = (codes: string[]) => codes.map((c) => [c[0] === "A" ? 0 : 1, c[1] === "A" ? 0 : 1] as [number, number]);

const labels = (pass: 1 | 2, values: string[]): Label<string>[] =>
  values.map((value, i) => ({ taskId: `t${i + 1}`, labelerName: pass === 1 ? "Ada" : "Grace", pass, value, createdAt: "2026-11-24T10:00:00.000Z" }));

const score = (codes: string[]) =>
  scoreAgreement({ jobId: "job-1", taskType: abType, pass1: labels(1, codes.map((c) => c[0]!)), pass2: labels(2, codes.map((c) => c[1]!)) });

const rep = (n: number, code: string) => Array<string>(n).fill(code);

/** 25 tasks: AA x10, BB x9, AB x3, BA x3. Agreement 19/25, kappa 0.5192. Enough tasks, enough variety. */
const TWENTY_FIVE = [...rep(10, "AA"), ...rep(9, "BB"), ...rep(3, "AB"), ...rep(3, "BA")];
/** The scorer tests' hand-worked example: kappa = 8/23. Exactly 10 tasks. */
const TEN = [...rep(5, "AA"), "AB", "BA", "BA", "BB", "BB"];

describe("mulberry32, the seeded generator", () => {
  it("gives the same sequence for the same seed", () => {
    const a = mulberry32(2026);
    const b = mulberry32(2026);
    const first = Array.from({ length: 50 }, () => a());
    expect(Array.from({ length: 50 }, () => b())).toEqual(first);
  });

  it("gives a different sequence for a different seed", () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    expect(Array.from({ length: 5 }, () => a())).not.toEqual(Array.from({ length: 5 }, () => b()));
  });

  it("stays in [0, 1) and is spread out, so resampling is not lopsided", () => {
    const next = mulberry32(99);
    const values = Array.from({ length: 10000 }, () => next());
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThan(1);
    expect(values.reduce((s, v) => s + v, 0) / values.length).toBeCloseTo(0.5, 1);
  });

  it("is pinned: seed 1 starts 0.62707394..., so a changed algorithm shows up here", () => {
    const next = mulberry32(1);
    expect(next()).toBeCloseTo(0.6270739405881613, 12);
    expect(next()).toBeCloseTo(0.002735721180215478, 12);
    expect(next()).toBeCloseTo(0.5274470399599522, 12);
  });
});

describe("percentile, by hand", () => {
  const five = [10, 20, 30, 40, 50];
  it("takes the ends, the middle and the quarter points of five values", () => {
    expect(percentile(five, 0)).toBe(10);
    expect(percentile(five, 1)).toBe(50);
    expect(percentile(five, 0.5)).toBe(30);
    expect(percentile(five, 0.25)).toBe(20);
  });

  it("interpolates between neighbours: position 0.1 * 4 = 0.4 gives 10 + 0.4 * 10", () => {
    expect(percentile(five, 0.1)).toBeCloseTo(14, 12);
  });

  it("returns the only value of a one-value list, and rejects an empty list", () => {
    expect(percentile([0.4], 0.025)).toBe(0.4);
    expect(() => percentile([], 0.5)).toThrow(RangeError);
  });
});

describe("cohensKappa from counts", () => {
  it("is 8/23 for the hand-worked example: 7 of 10 agreed, chance agreement 0.54", () => {
    // Pass 1 is A x6, B x4; Pass 2 is A x7, B x3: cross products 6*7 + 4*3 = 54, so p_e = 0.54.
    expect(cohensKappa(10, 7, 54)).toBeCloseTo(8 / 23, 12);
  });

  it("is 1 for perfect agreement with two categories in use", () => {
    expect(cohensKappa(10, 10, 50)).toBe(1);
  });

  it("is undefined (null) with no tasks, or when everything is one category", () => {
    expect(cohensKappa(0, 0, 0)).toBeNull();
    expect(cohensKappa(10, 10, 100)).toBeNull();
  });
});

/**
 * Hand-checkable bootstrap. The random source is scripted so each resample draws
 * exactly the tasks listed. The 10 tasks, as (Pass 1, Pass 2) categories:
 *
 *   tasks 0-3: (A,A)   tasks 4-5: (A,B)   task 6: (B,A)   tasks 7-9: (B,B)
 *
 * Pass 1 has 6 A and 4 B; Pass 2 has 5 A and 5 B. So p_o = 0.7, p_e = (6*5 + 4*5)/100 = 0.5,
 * and kappa = (0.7 - 0.5) / 0.5 = 0.4.
 *
 * Resamples (task numbers drawn):
 *   1. 0 1 2 3 4 5 6 7 8 9      the original data              kappa = 0.4
 *   2. 0 x10                    ten (A,A): one category        undefined, skipped
 *   3. 0 x5, 7 x5               five (A,A), five (B,B)         p_o = 1, p_e = 0.5, kappa = 1
 *   4. 4 x5, 6 x5               five (A,B), five (B,A)         p_o = 0, p_e = 0.5, kappa = -1
 */
describe("bootstrapKappaInterval, worked by hand with a scripted random source", () => {
  const PAIRS: Array<[number, number]> = [[0, 0], [0, 0], [0, 0], [0, 0], [0, 1], [0, 1], [1, 0], [1, 1], [1, 1], [1, 1]];
  /** A random source that makes the bootstrap draw these task numbers, in order. */
  const draws = (...tasks: number[]) => {
    const values = tasks.map((t) => (t + 0.5) / 10);
    let i = 0;
    return () => values[i++]!;
  };
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const times = (task: number, n: number) => Array<number>(n).fill(task);

  const original = range(0, 9);
  const oneCategory = times(0, 10);
  const perfect = [...times(0, 5), ...times(7, 5)];
  const swapped = [...times(4, 5), ...times(6, 5)];

  it("checks the starting point: the data's own kappa is 0.4", () => {
    expect(cohensKappa(10, 7, 6 * 5 + 4 * 5)).toBeCloseTo(0.4, 12);
  });

  it("takes the 2.5th and 97.5th percentiles of the defined kappas, skipping the undefined one", () => {
    const ci = bootstrapKappaInterval(PAIRS, { resamples: 4, random: draws(...original, ...oneCategory, ...perfect, ...swapped) })!;
    // Defined kappas, sorted: -1, 0.4, 1 (three of four resamples).
    // Lower: position 0.025 * 2 = 0.05, so -1 + 0.05 * 1.4 = -0.93.
    // Upper: position 0.975 * 2 = 1.95, so 0.4 + 0.95 * 0.6 = 0.97.
    expect(ci.resamples).toBe(3);
    expect(ci.lower).toBeCloseTo(-0.93, 12);
    expect(ci.upper).toBeCloseTo(0.97, 12);
  });

  it("still reports the interval when exactly half the resamples are defined", () => {
    // Defined kappas: 0.4 and 1 (two of four). Lower: 0.4 + 0.025 * 0.6 = 0.415. Upper: 0.4 + 0.975 * 0.6 = 0.985.
    const ci = bootstrapKappaInterval(PAIRS, { resamples: 4, random: draws(...original, ...oneCategory, ...oneCategory, ...perfect) })!;
    expect(ci.resamples).toBe(2);
    expect(ci.lower).toBeCloseTo(0.415, 12);
    expect(ci.upper).toBeCloseTo(0.985, 12);
  });

  it("reports it as unavailable when fewer than half are defined (one of four)", () => {
    expect(bootstrapKappaInterval(PAIRS, { resamples: 4, random: draws(...original, ...oneCategory, ...oneCategory, ...oneCategory) })).toBeNull();
  });

  it("reports it as unavailable when no resample has a defined kappa", () => {
    expect(bootstrapKappaInterval(PAIRS, { resamples: 2, random: draws(...oneCategory, ...oneCategory) })).toBeNull();
  });
});

describe("bootstrapKappaInterval, seeded", () => {
  it("is deterministic: the same labels give exactly the same interval, run after run", () => {
    const first = bootstrapKappaInterval(pairsOf(TWENTY_FIVE));
    expect(first).not.toBeNull();
    expect(bootstrapKappaInterval(pairsOf(TWENTY_FIVE))).toEqual(first);
    expect(bootstrapKappaInterval(pairsOf(TWENTY_FIVE))).toEqual(first);
  });

  it("depends on the seed, so the fixed seed is doing the work", () => {
    expect(bootstrapKappaInterval(pairsOf(TWENTY_FIVE), { seed: 1 })).not.toEqual(bootstrapKappaInterval(pairsOf(TWENTY_FIVE), { seed: 2 }));
  });

  it("never touches Math.random", () => {
    const original = Math.random;
    Math.random = () => {
      throw new Error("Math.random was called");
    };
    try {
      expect(bootstrapKappaInterval(pairsOf(TWENTY_FIVE))).not.toBeNull();
    } finally {
      Math.random = original;
    }
  });

  it("gives a sensible range around the point estimate for 25 tasks", () => {
    const ci = bootstrapKappaInterval(pairsOf(TWENTY_FIVE))!;
    const kappa = score(TWENTY_FIVE).kappa!;
    expect(kappa).toBeCloseTo(0.5192, 3);
    expect(ci.lower).toBeLessThan(kappa);
    expect(ci.upper).toBeGreaterThan(kappa);
    expect(ci.lower).toBeGreaterThan(-1);
    expect(ci.upper).toBeLessThanOrEqual(1);
    expect(ci.resamples).toBe(KAPPA_CI_RESAMPLES); // both categories are common, so no resample is undefined
  });

  it("is wider for fewer tasks: the 10-task example is wider than the 25-task one", () => {
    const wide = bootstrapKappaInterval(pairsOf(TEN))!;
    const narrow = bootstrapKappaInterval(pairsOf(TWENTY_FIVE))!;
    expect(wide.upper - wide.lower).toBeGreaterThan(narrow.upper - narrow.lower);
  });

  it("is exactly 1 to 1 for perfect agreement, with the few one-category resamples left out", () => {
    // Five (A,A) and five (B,B): every resample that uses both categories has kappa 1.
    // A resample of ten draws all from one category with probability 2 * (1/2)^10, about 0.2%.
    const ci = bootstrapKappaInterval(pairsOf([...rep(5, "AA"), ...rep(5, "BB")]))!;
    expect(ci.lower).toBe(1);
    expect(ci.upper).toBe(1);
    expect(ci.resamples).toBeLessThan(KAPPA_CI_RESAMPLES);
    expect(ci.resamples).toBeGreaterThan(KAPPA_CI_RESAMPLES - 15);
  });
});

describe("the interval is unavailable instead of guessed", () => {
  it("when every label is the same (kappa itself is undefined)", () => {
    const codes = rep(12, "AA");
    expect(bootstrapKappaInterval(pairsOf(codes))).toBeNull(); // every resample is one category
    const r = score(codes);
    expect(r.kappa).toBeNull();
    expect(r.kappaCi95).toBeNull();
  });

  it("with fewer than 10 paired tasks, and available at exactly 10", () => {
    const nine = [...rep(4, "AA"), ...rep(4, "BB"), "AB"];
    const ten = [...nine, "BA"];
    expect(KAPPA_CI_MIN_TASKS).toBe(10);
    expect(nine).toHaveLength(9);
    expect(bootstrapKappaInterval(pairsOf(nine))).toBeNull();
    expect(score(nine).kappa).not.toBeNull(); // kappa is fine; only the interval is withheld
    expect(score(nine).kappaCi95).toBeNull();
    expect(score(ten).kappaCi95).not.toBeNull();
  });

  it("with no tasks at all", () => {
    expect(bootstrapKappaInterval([])).toBeNull();
    expect(scoreAgreement({ jobId: "j", taskType: abType, pass1: [], pass2: [] }).kappaCi95).toBeNull();
  });
});

describe("the interval in the agreement report", () => {
  it("is the bootstrap of the same paired categories, and the same on every scoring", () => {
    const a = score(TWENTY_FIVE);
    const b = score(TWENTY_FIVE);
    expect(a.kappaCi95).toEqual(bootstrapKappaInterval(pairsOf(TWENTY_FIVE)));
    expect(b.kappaCi95).toEqual(a.kappaCi95);
  });

  it("leaves every other number in the report as it was", () => {
    const r = score(TEN);
    expect(r.kappa).toBeCloseTo(8 / 23, 10);
    expect(r.percentAgreement).toBeCloseTo(70, 10);
    expect(r.agreedCount).toBe(7);
    expect(r.disagreements.map((d) => d.taskId)).toEqual(["t6", "t7", "t8"]);
  });
});

describe("the interval in the agreement JSON", () => {
  const doc = (report: AgreementReport) => JSON.parse(summaryToJson(report, "2026-11-24T12:00:00.000Z"));

  it("is kappaCi95 with lower, upper and resamples, matching the report", () => {
    const report = score(TWENTY_FIVE);
    const out = doc(report);
    expect(Object.keys(out.kappaCi95).sort()).toEqual(["lower", "resamples", "upper"]);
    expect(out.kappaCi95).toEqual(report.kappaCi95);
    expect(out.kappaCi95.resamples).toBe(1000);
  });

  it("is null, not missing, when the interval is unavailable", () => {
    const out = doc(score(["AA", "AB", "BA", "BB"]));
    expect("kappaCi95" in out).toBe(true);
    expect(out.kappaCi95).toBeNull();
    expect(doc(score(rep(12, "AA"))).kappaCi95).toBeNull();
  });

  it("sits next to kappa and leaves the other fields alone", () => {
    const out = doc(score(TWENTY_FIVE));
    expect(Object.keys(out).slice(0, 7)).toEqual(["jobId", "exportedAt", "totalDoubleLabeled", "agreedCount", "percentAgreement", "kappa", "kappaCi95"]);
    expect(out.kappa).toBeCloseTo(0.5192, 3);
  });
});

describe("describeKappaInterval: the quiet line on the dashboard", () => {
  const report = (over: Partial<AgreementReport>): AgreementReport => ({
    jobId: "j",
    totalDoubleLabeled: 25,
    agreedCount: 19,
    percentAgreement: 76,
    kappa: 0.2,
    kappaCi95: { lower: 0.02, upper: 0.34, resamples: 1000 },
    disagreements: [],
    ...over,
  });

  it("reads like the example in the brief", () => {
    expect(describeKappaInterval(report({}))).toBe("95% confidence interval: 0.02 to 0.34 (bootstrap, 1000 resamples)");
  });

  it("rounds to two places, keeps a minus sign, and never shows -0.00", () => {
    expect(describeKappaInterval(report({ kappaCi95: { lower: -0.1234, upper: 0.5678, resamples: 998 } }))).toBe(
      "95% confidence interval: -0.12 to 0.57 (bootstrap, 998 resamples)",
    );
    expect(describeKappaInterval(report({ kappaCi95: { lower: -0.001, upper: 0.2, resamples: 1000 } }))).toContain("0.00 to 0.20");
    expect(describeKappaInterval(report({ kappaCi95: { lower: -0.001, upper: 0.2, resamples: 1000 } }))).not.toContain("-0.00");
  });

  it("says why it is not available when there are too few tasks", () => {
    expect(describeKappaInterval(report({ totalDoubleLabeled: 9, kappaCi95: null }))).toBe(
      "95% confidence interval: not available (needs at least 10 tasks labeled in both passes)",
    );
  });

  it("says so when enough tasks were labeled but too many resamples had no defined kappa", () => {
    expect(describeKappaInterval(report({ kappaCi95: null }))).toBe(
      "95% confidence interval: not available (kappa was undefined in too many resamples)",
    );
  });

  it("shows nothing when kappa itself is undefined", () => {
    expect(describeKappaInterval(report({ kappa: null, kappaCi95: null }))).toBeNull();
  });
});
