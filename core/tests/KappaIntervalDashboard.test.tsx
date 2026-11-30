// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ExportFile } from "../src/export";
import { JobDashboard, LabelSession, describeAgreement, memoryStore, type DashboardJob, type KeyValueStore } from "../src/session";
import type { Pass, TaskType } from "../src/types";
import { dummyType } from "./dummyTaskType";
import { fixedClock, job, makeTasks } from "./helpers";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const entryOf = (n: number): DashboardJob => ({
  job,
  tasks: makeTasks(...Array.from({ length: n }, (_, i) => `t${i + 1}`)),
  taskType: dummyType as TaskType,
});

function label(store: KeyValueStore, e: DashboardJob, pass: Pass, name: string, values: Array<"A" | "B">) {
  const s = LabelSession.open({ job: e.job, tasks: e.tasks, taskType: e.taskType, pass, labelerName: name, store, now: fixedClock });
  for (const v of values) {
    s.setDraft(v);
    s.submit();
  }
}

function show(e: DashboardJob, store: KeyValueStore) {
  const files: ExportFile[] = [];
  act(() => root.render(<JobDashboard jobs={[e]} store={store} onDownload={(f) => files.push(f)} />));
  return files;
}
const q = (sel: string) => container.querySelector(sel) as HTMLElement | null;
const button = (name: string) => [...container.querySelectorAll("button")].find((b) => b.textContent === name) as HTMLButtonElement;

/**
 * 12 tasks, 10 agreed (the passes differ at tasks 5 and 10). Each pass uses 6 A and 6 B, so p_e = 0.5
 * and kappa = (10/12 - 0.5) / 0.5 = 0.67. Kappa is defined and there are enough tasks for an interval.
 */
const P1 = ["A", "A", "A", "A", "A", "B", "B", "B", "B", "B", "A", "B"] as const;
const P2 = ["A", "A", "A", "A", "B", "B", "B", "B", "B", "A", "A", "B"] as const;

describe("the confidence interval line on the dashboard", () => {
  it("shows one quiet line inside the kappa tile, in the brief's wording", () => {
    const e = entryOf(12);
    const store = memoryStore();
    label(store, e, 1, "Ada", [...P1]);
    label(store, e, 2, "Grace", [...P2]);
    show(e, store);

    const line = q(".lf-tile-kappa .lf-ci");
    expect(line).not.toBeNull();
    expect(line!.textContent).toMatch(/^95% confidence interval: -?\d\.\d\d to -?\d\.\d\d \(bootstrap, \d+ resamples\)$/);
    expect(container.querySelectorAll(".lf-ci")).toHaveLength(1);
    // It comes after the kappa figure and the band, so it reads as a footnote to them.
    const parts = [...q(".lf-tile-kappa")!.querySelectorAll("dd")].map((d) => d.className);
    expect(parts).toEqual(["lf-kappa", "lf-tile-sub", "lf-ci"]);
  });

  it("matches the interval in the exported agreement JSON, number for number", () => {
    const e = entryOf(12);
    const store = memoryStore();
    label(store, e, 1, "Ada", [...P1]);
    label(store, e, 2, "Grace", [...P2]);
    const files = show(e, store);
    act(() => void button("Download agreement (JSON)").click());

    const { kappaCi95 } = JSON.parse(files[0]!.content) as { kappaCi95: { lower: number; upper: number; resamples: number } };
    expect(kappaCi95.resamples).toBeGreaterThan(900);
    const two = (x: number) => (Math.round(x * 100) / 100 || 0).toFixed(2);
    expect(q(".lf-ci")!.textContent).toBe(`95% confidence interval: ${two(kappaCi95.lower)} to ${two(kappaCi95.upper)} (bootstrap, ${kappaCi95.resamples} resamples)`);
  });

  it("shows the same line again on a second render of the same labels", () => {
    const e = entryOf(12);
    const store = memoryStore();
    label(store, e, 1, "Ada", [...P1]);
    label(store, e, 2, "Grace", [...P2]);
    show(e, store);
    const first = q(".lf-ci")!.textContent;
    show(e, store);
    expect(q(".lf-ci")!.textContent).toBe(first);
  });

  it("leaves the plain-English reading and the advice line unchanged", () => {
    const e = entryOf(12);
    const store = memoryStore();
    label(store, e, 1, "Ada", [...P1]);
    label(store, e, 2, "Grace", [...P2]);
    show(e, store);
    expect(q(".lf-agreement")!.textContent).toBe("Labelers agreed on 10 of 12 tasks. Kappa 0.67, usually read as substantial agreement.");
    expect(q(".lf-agreement")!.textContent).not.toMatch(/confidence|interval|bootstrap/);
    expect(q(".lf-advice")!.textContent).not.toMatch(/confidence|interval|bootstrap/);
    expect(describeAgreement({ labels: [{} as never] }, { labels: [{} as never] }, null)).toBe("Agreement could not be scored.");
  });

  it("says it is not available, and why, with fewer than 10 tasks", () => {
    const e = entryOf(4);
    const store = memoryStore();
    label(store, e, 1, "Ada", ["A", "B", "A", "A"]);
    label(store, e, 2, "Grace", ["A", "A", "A", "B"]);
    show(e, store);
    expect(q(".lf-ci")!.textContent).toBe("95% confidence interval: not available (needs at least 10 tasks labeled in both passes)");
  });

  it("shows no line when kappa itself is undefined (every label the same)", () => {
    const e = entryOf(12);
    const store = memoryStore();
    label(store, e, 1, "Ada", Array(12).fill("A"));
    label(store, e, 2, "Grace", Array(12).fill("A"));
    show(e, store);
    expect(q(".lf-kappa")!.textContent).toBe("n/a");
    expect(q(".lf-ci")).toBeNull();
  });
});
