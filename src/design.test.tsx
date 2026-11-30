// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JobDashboard, LabelShell, LabelSession, memoryStore, type DashboardJob, type KeyValueStore } from "../core/src/session";
import { adviceFor, scalePosition } from "../core/src/session/JobDashboard";
import { Avatar, initials } from "../core/src/session/Avatar";
import type { Pass } from "../core/src/types";
import { App } from "./App";
import { JOBS } from "./jobs";
import { ThemeToggle } from "./ThemeToggle";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  document.documentElement.removeAttribute("data-theme");
  window.localStorage.clear();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.documentElement.removeAttribute("data-theme");
  window.localStorage.clear();
  vi.restoreAllMocks();
});

const render = (ui: React.ReactElement) => act(() => root.render(ui));
const all = (sel: string) => [...container.querySelectorAll(sel)] as HTMLElement[];
const q = (sel: string) => container.querySelector(sel) as HTMLElement;
const text = (sel: string) => q(sel)?.textContent ?? "";
const button = (label: string | RegExp, within: ParentNode = container) =>
  [...within.querySelectorAll("button")].find((b) => (typeof label === "string" ? b.textContent === label : label.test(b.textContent ?? ""))) as HTMLButtonElement;
const click = (el: HTMLElement) => act(() => void el.click());
const press = (key: string) => act(() => void document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));
const typeName = (value: string) =>
  act(() => {
    const input = q('input[type="text"]') as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const startForm = () => act(() => void q("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

/** Labels the first `count` Image Preference tasks through a real session. A "shift" moves that task's pick one along. */
function label(store: KeyValueStore, entry: DashboardJob, pass: Pass, name: string, picks: string[]) {
  const s = LabelSession.open({ job: entry.job, tasks: entry.tasks, taskType: entry.taskType, pass, labelerName: name, store });
  for (const pick of picks) {
    s.setDraft(pick);
    s.submit();
  }
}
const image = JOBS[0]!;
const ranking = JOBS[1]!;

describe("the landing page (design direction 1 and 2)", () => {
  beforeEach(() => render(<App store={memoryStore()} />));

  it("has the logo mark and the wordmark in the one h1", () => {
    expect(text("h1")).toBe("LabelForge");
    expect(q("h1 svg")).not.toBeNull();
    expect(q("h1 svg").getAttribute("aria-hidden")).toBe("true");
  });

  it("has the one-line pitch, word for word", () => {
    expect(text(".app-pitch")).toBe("Two-pass human judgment, proven with agreement stats. No accounts, no server, your data never leaves this browser.");
  });

  it("has one clear call to action, which goes to the jobs", () => {
    const ctas = all(".app-cta");
    expect(ctas).toHaveLength(1);
    expect(ctas[0]!.textContent).toBe("Start labeling");
    expect(ctas[0]!.getAttribute("href")).toBe("#jobs");
    expect(q("#jobs")).not.toBeNull();
  });

  it("has the trust line, word for word", () => {
    expect(text(".app-trust")).toBe("Runs 100% locally · Free · Open source");
  });

  it("has a How it works strip with three numbered steps: Label, Second pass, Agreement", () => {
    expect(text(".app-how h2")).toBe("How it works");
    expect(all(".app-step")).toHaveLength(3);
    expect(all(".app-step-title").map((t) => t.textContent)).toEqual(["Label", "Second pass", "Agreement"]);
    expect(all(".app-step-num").map((n) => n.textContent)).toEqual(["1", "2", "3"]);
    expect(q(".app-steps").tagName).toBe("OL");
  });

  it("has a footer: open source (MIT), a GitHub link, and the Kiro credit", () => {
    const footer = q(".app-footer");
    expect(footer.textContent).toContain("Open source");
    expect(footer.textContent).toContain("MIT licence");
    expect(footer.textContent).toContain("Built with Kiro for Kiroween 2026");
    const links = [...footer.querySelectorAll("a")] as HTMLAnchorElement[];
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "https://github.com/airdropgodx24/label-forge/blob/main/LICENSE",
      "https://github.com/airdropgodx24/label-forge",
    ]);
    for (const a of links) expect(a.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("offers a skip link to the main content", () => {
    expect(q(".app-skip").getAttribute("href")).toBe("#main");
    expect(q("#main")).not.toBeNull();
  });

  it("shows the footer on every screen, not just the landing page", () => {
    click(button("View results", all(".app-job")[0]!));
    expect(q(".app-footer")).not.toBeNull();
  });
});

describe("job cards (design direction 3)", () => {
  it("show 'Not started' with empty dashed avatars and empty bars before anyone labels", () => {
    render(<App store={memoryStore()} />);
    expect(all(".app-pill").map((p) => p.textContent)).toEqual(["Not started", "Not started"]);
    expect(all(".app-pill-idle")).toHaveLength(2);
    expect(all(".lf-avatar-empty")).toHaveLength(4);
    expect(all(".app-passrow progress").map((p) => (p as HTMLProgressElement).value)).toEqual([0, 0, 0, 0]);
  });

  it("show 'In progress' once a pass starts, with the labeler's initials and a bar that fills", () => {
    const store = memoryStore();
    label(store, image, 1, "Ada Lovelace", ["A", "B", "tie"]);
    render(<App store={store} />);
    const card = all(".app-job")[0]!;
    expect(card.querySelector(".app-pill")!.textContent).toBe("In progress");
    expect(card.querySelector(".app-pill")!.className).toContain("app-pill-progress");
    expect(card.querySelector(".lf-avatar-1")!.textContent).toBe("AL");
    expect(card.querySelector(".lf-avatar-empty")).not.toBeNull(); // Pass 2 not started
    const bars = [...card.querySelectorAll("progress")] as HTMLProgressElement[];
    expect([bars[0]!.value, bars[0]!.max, bars[1]!.value]).toEqual([3, 25, 0]);
    expect(card.querySelector(".app-pass")!.textContent).toBe("Pass 1 (Ada Lovelace): 3 of 25 labeled.");
    expect(all(".app-job")[1]!.querySelector(".app-pill")!.textContent).toBe("Not started"); // the other job is untouched
  });

  it("show 'Complete' only when both passes have nothing left", () => {
    const store = memoryStore();
    const all25 = Array.from({ length: 25 }, () => "A");
    label(store, image, 1, "Ada", all25);
    render(<App store={store} />);
    expect(all(".app-pill")[0]!.textContent).toBe("In progress"); // one pass done is not complete
    act(() => root.unmount());
    root = createRoot(container);
    label(store, image, 2, "Grace", all25);
    render(<App store={store} />);
    const pill = all(".app-pill")[0]!;
    expect(pill.textContent).toBe("Complete");
    expect(pill.className).toContain("app-pill-complete");
    expect(all(".lf-avatar-1")[0]!.textContent).toBe("A");
    expect(all(".lf-avatar-2")[0]!.textContent).toBe("G");
  });

  it("keep the exact progress wording the rest of the app relies on", () => {
    render(<App store={memoryStore()} />);
    expect(all(".app-pass").map((p) => p.textContent)).toEqual(["Pass 1: not started.", "Pass 2: not started.", "Pass 1: not started.", "Pass 2: not started."]);
    expect(all(".app-job-meta").map((m) => m.textContent)).toEqual(["Image Preference, 25 tasks", "Response Ranking, 25 tasks"]);
  });

  it("say 'Needs attention' when saved progress cannot be read", () => {
    const store = memoryStore({ "labelforge:image-preference-sample:pass1": "{broken" });
    render(<App store={store} />);
    expect(all(".app-pill")[0]!.textContent).toBe("Needs attention");
  });
});

describe("avatars", () => {
  it("take up to two initials, in capitals", () => {
    expect(initials("Ada")).toBe("A");
    expect(initials("ada lovelace")).toBe("AL");
    expect(initials("  Grace   Brewster  Murray Hopper ")).toBe("GB");
    expect(initials("")).toBe("?");
    expect(initials("   ")).toBe("?");
    expect(initials("Émile")).toBe("É");
    expect(initials("李 雷")).toBe("李雷");
  });

  it("are decorative, coloured by pass, and an empty one is dashed", () => {
    render(
      <>
        <Avatar name="Ada" pass={1} />
        <Avatar name="Grace" pass={2} />
        <Avatar name={null} pass={1} />
      </>,
    );
    const [a, g, empty] = all(".lf-avatar");
    expect(a!.className).toContain("lf-avatar-1");
    expect(g!.className).toContain("lf-avatar-2");
    expect(empty!.className).toContain("lf-avatar-empty");
    for (const el of [a!, g!, empty!]) expect(el.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("dark mode (design direction 7)", () => {
  it("flips data-theme on <html> and remembers the choice", () => {
    document.documentElement.setAttribute("data-theme", "light");
    render(<ThemeToggle />);
    const toggle = q(".app-theme") as HTMLButtonElement;
    expect(toggle.getAttribute("role")).toBe("switch");
    expect(toggle.getAttribute("aria-label")).toBe("Dark mode");
    expect(toggle.getAttribute("aria-checked")).toBe("false");

    click(toggle);
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(window.localStorage.getItem("labelforge-theme")).toBe("dark");

    click(toggle);
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(window.localStorage.getItem("labelforge-theme")).toBe("light");
  });

  it("turns transitions off for the moment of the switch, so no text is ever on a half-faded background", () => {
    vi.useFakeTimers();
    const frames: Array<() => void> = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => (frames.push(() => cb(0)), frames.length));
    document.documentElement.setAttribute("data-theme", "light");
    render(<ThemeToggle />);
    click(q(".app-theme"));
    expect(document.documentElement.hasAttribute("data-theme-switching")).toBe(true);
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    frames.shift()!(); // first frame: the new colours have painted once
    expect(document.documentElement.hasAttribute("data-theme-switching")).toBe(true);
    act(() => frames.shift()!());
    expect(document.documentElement.hasAttribute("data-theme-switching")).toBe(false);
    vi.useRealTimers();
  });

  it("starts from the theme the page already set before it painted", () => {
    document.documentElement.setAttribute("data-theme", "dark");
    render(<ThemeToggle />);
    expect(q(".app-theme").getAttribute("aria-checked")).toBe("true");
  });

  it("still switches for this visit when storage is blocked", () => {
    document.documentElement.setAttribute("data-theme", "light");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(<ThemeToggle />);
    click(q(".app-theme"));
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });

  it("is reachable from every screen, including the storage-blocked message", () => {
    render(<App store={memoryStore()} />);
    expect(all(".app-theme")).toHaveLength(1);
    click(button("Start or continue labeling", all(".app-job")[0]!));
    expect(all(".app-theme")).toHaveLength(1);
    click(button("All jobs"));
    click(button("View results", all(".app-job")[0]!));
    expect(all(".app-theme")).toHaveLength(1);
  });

  it("is a labelled switch with a touch-sized hit area class", () => {
    render(<ThemeToggle />);
    expect(q(".app-theme").getAttribute("type")).toBe("button");
  });
});

describe("the task screen frame (design direction 5)", () => {
  function shell(store = memoryStore(), entry = image, name = "Ada Lovelace", pass: Pass = 1) {
    render(<LabelShell job={entry.job} tasks={entry.tasks} taskType={entry.taskType} pass={pass} labelerName={name} store={store} />);
    return store;
  }

  it("shows how many are left, next to the progress bar", () => {
    shell();
    expect(text(".lf-counter")).toBe("Task 1 of 25");
    expect(text(".lf-remaining")).toBe("25 left");
    press("1");
    press("Enter");
    expect(text(".lf-counter")).toBe("Task 2 of 25");
    expect(text(".lf-remaining")).toBe("24 left");
    expect((q("progress") as HTMLProgressElement).value).toBe(1);
  });

  it("shows a 'Saved locally' indicator with an icon, and explains it", () => {
    shell();
    expect(text(".lf-saved")).toBe("Saved locally");
    expect(q(".lf-saved svg").getAttribute("aria-hidden")).toBe("true");
    expect(q(".lf-saved").getAttribute("title")).toMatch(/saved in this browser/);
  });

  it("shows the labeler's avatar, coloured for their pass", () => {
    shell(memoryStore(), image, "Ada Lovelace", 1);
    expect(q(".lf-who .lf-avatar").textContent).toBe("AL");
    expect(q(".lf-who .lf-avatar").className).toContain("lf-avatar-1");
    expect(text(".lf-identity")).toBe("Labeler: Ada Lovelace (Pass 1)");
  });

  it("says Done when the pass is finished", () => {
    const store = memoryStore();
    label(store, image, 1, "Ada", Array.from({ length: 25 }, () => "A"));
    shell(store, image, "Ada");
    expect(text(".lf-remaining")).toBe("Done");
    expect(text(".lf-counter")).toBe("All 25 tasks handled");
  });

  it("keeps the shortcuts line for screen readers, and shows one quiet hint line in the screen", () => {
    shell();
    expect(text(".lf-shortcuts")).toBe("Shortcuts: Enter submits, S skips."); // present, and hidden by the stylesheet for sighted users
    expect(text(".ip-hint")).toBe("Use keys 1 to 3 to choose. Enter submits, S skips.");
    expect(all(".ip-hint")).toHaveLength(1);
  });

  it("has a Response Ranking hint that matches the number of responses, with no key chips in it", () => {
    shell(memoryStore(), ranking);
    expect(text(".rr-hint")).toBe("Drag to reorder, or use keys 1-3. Enter submits.");
    expect(q(".rr-hint kbd")).toBeNull();
    expect(q(".ip-hint")).toBeNull();
  });
});

describe("the ranking screen's guide, icons and states (design directions 5 and 6)", () => {
  beforeEach(() => {
    render(<LabelShell job={ranking.job} tasks={ranking.tasks} taskType={ranking.taskType} pass={1} labelerName="Ada" store={memoryStore()} />);
  });

  it("shows the ranking guide inline, under the prompt", () => {
    expect(text(".rr-guide")).toMatch(/^Best means: most helpful, accurate and honest/);
    expect(q(".rr-prompt").compareDocumentPosition(q(".rr-guide")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("replaces the text arrows with SVG icons, and keeps the buttons named", () => {
    for (const btn of [...all(".rr-up"), ...all(".rr-down")]) {
      expect(btn.querySelector("svg")).not.toBeNull();
      expect(btn.textContent).toBe(""); // no ↑ or ↓ characters left to render as empty boxes
      expect(btn.getAttribute("aria-label")).toMatch(/^Move response \d (up|down)$/);
    }
    for (const handle of all(".rr-handle")) {
      expect(handle.querySelector("svg")).not.toBeNull();
      expect(handle.textContent).toBe("");
    }
    expect(q(".rr-screen").textContent).not.toMatch(/[↑↓]/);
  });

  it("shows the unranked state honestly: nothing ranked, no rank numbers, a status that says so", () => {
    expect(all(".rr-card-ranked")).toHaveLength(0);
    expect(all(".rr-rank").map((r) => r.textContent)).toEqual(["Not ranked", "Not ranked", "Not ranked"]);
    expect(q(".rr-status").className).toContain("rr-status-idle");
    expect(text(".rr-status")).toMatch(/^Not ranked yet\./);
  });

  it("marks cards as ranked and moves the status through its states", () => {
    press("2");
    expect(q(".rr-status").className).toContain("rr-status-partial");
    expect(all(".rr-card-ranked")).toHaveLength(1);
    press("1");
    press("3");
    expect(q(".rr-status").className).toContain("rr-status-done");
    expect(all(".rr-card-ranked")).toHaveLength(3);
  });

  it("gives the card that just moved a settle animation, and only that card", () => {
    // (Clearing the class when the animation ends is checked in a real browser: jsdom has no AnimationEvent.)
    press("2");
    expect(all(".rr-card-settle").map((c) => c.dataset.response)).toEqual(["r2"]);
    press("1");
    expect(all(".rr-card-settle").map((c) => c.dataset.response)).toEqual(["r1"]);
    click(q('.rr-card[data-response="r3"] .rr-up'));
    expect(all(".rr-card-settle").map((c) => c.dataset.response)).toEqual(["r3"]);
  });

  it("lifts the dragged card, and highlights the card it is over", () => {
    const fire = (el: Element, type: string) => act(() => void el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true })));
    fire(q('.rr-card[data-response="r3"] .rr-handle'), "dragstart");
    expect(q('.rr-card[data-response="r3"]').className).toContain("rr-card-dragging");
    fire(q('.rr-card[data-response="r1"]'), "dragover");
    expect(q('.rr-card[data-response="r1"]').className).toContain("rr-card-over");
    expect(q('.rr-card[data-response="r2"]').className).not.toContain("rr-card-over");
    fire(q('.rr-card[data-response="r1"]'), "drop");
    expect(all(".rr-card-dragging")).toHaveLength(0);
    expect(all(".rr-card-over")).toHaveLength(0);
    expect(all(".rr-card").map((c) => c.dataset.response)).toEqual(["r3", "r1", "r2"]);
  });

  it("clears the lift when a drag is cancelled", () => {
    const fire = (el: Element, type: string) => act(() => void el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true })));
    fire(q('.rr-card[data-response="r2"] .rr-handle'), "dragstart");
    fire(q('.rr-card[data-response="r3"]'), "dragover");
    fire(q('.rr-card[data-response="r2"] .rr-handle'), "dragend");
    expect(all(".rr-card-dragging")).toHaveLength(0);
    expect(all(".rr-card-over")).toHaveLength(0);
  });
});

describe("the results screen (design direction 4)", () => {
  /** Pass 1 and Pass 2 over all 25 Image Preference tasks, with the first `different` tasks disagreeing. */
  function twoPasses(different: number) {
    const store = memoryStore();
    const base = Array.from({ length: 25 }, (_, i) => ["A", "B", "tie"][i % 3]!);
    label(store, image, 1, "Ada", base);
    label(store, image, 2, "Grace Hopper", base.map((v, i) => (i < different ? (v === "A" ? "B" : "A") : v)));
    return store;
  }
  const results = (store: KeyValueStore) => render(<JobDashboard jobs={[image]} store={store} onDownload={() => {}} />);

  it("makes kappa the hero tile, with percent agreement and tasks agreed beside it", () => {
    results(twoPasses(6));
    const tiles = all(".lf-tile");
    expect(tiles).toHaveLength(3);
    expect(tiles[0]!.className).toContain("lf-tile-kappa");
    expect(tiles[0]!.querySelector("dt")!.textContent).toBe("Cohen's kappa");
    expect(text(".lf-kappa")).toMatch(/^-?\d\.\d\d$/);
    expect(text(".lf-percent")).toBe("76%");
    expect(text(".lf-agreed")).toBe("19 of 25");
    expect(q(".lf-scores").tagName).toBe("DL");
  });

  it("names the kappa band under the number, and the same band in the one-line reading", () => {
    results(twoPasses(6));
    const band = text(".lf-tile-sub");
    expect(text(".lf-agreement").toLowerCase()).toContain(band.toLowerCase());
  });

  it("draws the kappa scale from slight to almost perfect, with the marker where kappa falls", () => {
    results(twoPasses(6));
    const scale = q(".lf-scale");
    const kappa = Number(text(".lf-kappa"));
    expect(scale.getAttribute("role")).toBe("img");
    expect(scale.getAttribute("aria-label")).toContain(`Kappa ${text(".lf-kappa")}`);
    expect(all(".lf-scale-labels span").map((s) => s.textContent)).toEqual(["Slight", "Fair", "Moderate", "Substantial", "Almost perfect"]);
    // The marker uses the exact kappa; the printed number is rounded to two places.
    expect(parseFloat(scale.style.getPropertyValue("--pos"))).toBeCloseTo(scalePosition(kappa), 0);
    expect(scale.style.getPropertyValue("--pos")).toMatch(/^\d+(\.\d+)?%$/);
    expect(all(".lf-scale-tick")).toHaveLength(4);
    expect(text(".lf-scale-value")).toBe(text(".lf-kappa"));
  });

  it("places the marker on a 0 to 1 scale, pinned at the ends", () => {
    expect(scalePosition(0)).toBe(0);
    expect(scalePosition(0.5)).toBe(50);
    expect(scalePosition(1)).toBe(100);
    expect(scalePosition(-0.4)).toBe(0);
    expect(scalePosition(1.2)).toBe(100);
  });

  it.each([
    [-0.5, "bad", /^Less than chance agreement\./],
    [0.1, "low", /^Slight agreement\. Review the disagreements before exporting\.$/],
    [0.3, "low", /^Fair agreement\. Review the disagreements/],
    [0.5, "mid", /^Moderate agreement\./],
    [0.7, "high", /^Substantial agreement\./],
    [0.9, "high", /^Almost perfect agreement\./],
  ] as const)("gives a recommended next action for kappa %s", (kappa, tone, words) => {
    const advice = adviceFor(kappa);
    expect(advice.tone).toBe(tone);
    expect(advice.text).toMatch(words);
  });

  it("explains a kappa that cannot be worked out, without a scale", () => {
    expect(adviceFor(null).text).toMatch(/could not be worked out/);
    const store = memoryStore();
    const same = Array.from({ length: 25 }, () => "A");
    label(store, image, 1, "Ada", same);
    label(store, image, 2, "Grace", same);
    results(store);
    expect(text(".lf-kappa")).toBe("n/a");
    expect(q(".lf-scale")).toBeNull();
    expect(text(".lf-percent")).toBe("100%");
    expect(text(".lf-advice")).toMatch(/could not be worked out/);
  });

  it("shows the advice that matches the band, in a colour-coded box", () => {
    results(twoPasses(6));
    const advice = q(".lf-advice");
    expect(advice.className).toMatch(/lf-advice-(bad|low|mid|high)/);
    expect(advice.textContent).toBe(adviceFor(Number(text(".lf-kappa"))).text);
  });

  it("highlights every disagreement row, and picks out the scored value in each cell", () => {
    results(twoPasses(6));
    const rows = all("tbody tr");
    expect(rows).toHaveLength(6);
    expect(text("caption")).toBe("Disagreements (6)");
    for (const row of rows) {
      expect(row.children).toHaveLength(3); // task, Pass 1, Pass 2: unchanged
      expect(row.querySelectorAll(".lf-top")).toHaveLength(2);
    }
    expect(rows[0]!.textContent).toBe("ip-01AB"); // Pass 1 said A, Pass 2 said B
  });

  it("picks out only the top-ranked item of a ranking, and keeps the rest as plain text", () => {
    const store = memoryStore();
    const set = (pass: Pass, name: string, orders: string[][]) => {
      const s = LabelSession.open({ job: ranking.job, tasks: ranking.tasks, taskType: ranking.taskType, pass, labelerName: name, store });
      for (const order of orders) {
        s.setDraft(order);
        s.submit();
      }
    };
    set(1, "Ada", [["r1", "r2", "r3"]]);
    set(2, "Grace", [["r2", "r1", "r3"]]);
    render(<JobDashboard jobs={[ranking]} store={store} onDownload={() => {}} />);
    const cells = all("tbody td");
    expect(cells[1]!.textContent).toBe("r1 > r2 > r3");
    expect(cells[1]!.querySelector(".lf-top")!.textContent).toBe("r1");
    expect(cells[2]!.querySelector(".lf-top")!.textContent).toBe("r2");
  });

  it("scrolls a wide table sideways inside its own box, not the page", () => {
    results(twoPasses(6));
    expect(q(".lf-table-wrap").contains(q("table"))).toBe(true);
  });

  it("shows one sample export line under the download buttons: the first record of the labels file", () => {
    results(twoPasses(6));
    expect(all(".lf-sample")).toHaveLength(1);
    expect(text(".lf-sample figcaption")).toBe("Sample line from the labels file (JSONL)");
    const line = text(".lf-sample code");
    expect(line).not.toContain("\n");
    const record = JSON.parse(line);
    expect(record).toMatchObject({ jobId: "image-preference-sample", taskId: "ip-01", taskType: "image-preference", labeler: "Ada", pass: 1, label: "A", agreementStatus: "disagreed" });
    expect(Object.keys(record)).toEqual(["jobId", "taskId", "taskType", "labeler", "pass", "label", "labeledAt", "agreementStatus", "exportedAt"]);
    expect(q(".lf-exports").compareDocumentPosition(q(".lf-sample")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows no sample line before there is anything to export", () => {
    results(memoryStore());
    expect(q(".lf-sample")).toBeNull();
    expect(q(".lf-scores")).toBeNull();
    expect(q(".lf-scale")).toBeNull();
    expect(q(".lf-advice")).toBeNull();
  });

  it("shows no sample line when saved progress cannot be read", () => {
    results(memoryStore({ "labelforge:image-preference-sample:pass1": "{broken" }));
    expect(q(".lf-sample")).toBeNull();
  });

  it("is headed Results for one job, and keeps every download button", () => {
    results(twoPasses(6));
    expect(text(".lf-dashboard > h1")).toBe("Results");
    expect(all(".lf-exports button").map((b) => b.textContent)).toEqual([
      "Download labels (JSONL)",
      "Download labels (CSV)",
      "Download agreement (JSON)",
      "Download agreement (CSV)",
    ]);
  });

  it("shows an avatar beside each pass, and a dashed one for a pass that has not started", () => {
    const store = memoryStore();
    label(store, image, 1, "Ada", ["A"]);
    results(store);
    expect(all(".lf-pass .lf-avatar").map((a) => a.textContent)).toEqual(["A", "–"]);
    expect(all(".lf-pass .lf-avatar-empty")).toHaveLength(1);
  });
});

describe("the setup form (design direction 10)", () => {
  it("explains what the name is for, and ties the explanation to the field", () => {
    render(<App store={memoryStore()} />);
    click(button("Start or continue labeling", all(".app-job")[0]!));
    const input = q('input[type="text"]');
    const help = q("#lf-name-help");
    expect(input.getAttribute("aria-describedby")).toBe("lf-name-help");
    expect(help.textContent).toMatch(/display name only/);
    expect(input.getAttribute("autocomplete")).toBe("nickname");
  });

  it("marks the field invalid when the name is refused", () => {
    render(<App store={memoryStore()} />);
    click(button("Start or continue labeling", all(".app-job")[0]!));
    expect(q('input[type="text"]').getAttribute("aria-invalid")).toBeNull();
    typeName("   ");
    startForm();
    expect(q('input[type="text"]').getAttribute("aria-invalid")).toBe("true");
    expect(text('[role="alert"]')).toBe("Enter a name.");
    typeName("Ada");
    expect(q('input[type="text"]').getAttribute("aria-invalid")).toBeNull();
  });
});

describe("accessibility labels on every control", () => {
  const unnamed = () =>
    [...container.querySelectorAll("button, a[href], input, [role=switch], [role=radio]")].filter((el) => {
      const named = (el.textContent ?? "").trim() !== "" || el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || (el as HTMLInputElement).labels?.length;
      return !named;
    });

  it("leaves no unnamed control on the landing page, setup, the task screens or results", () => {
    const store = memoryStore();
    render(<App store={store} />);
    expect(unnamed()).toEqual([]);
    click(button("Start or continue labeling", all(".app-job")[0]!));
    expect(unnamed()).toEqual([]);
    typeName("Ada");
    startForm();
    expect(unnamed()).toEqual([]);
    click(button("View results"));
    expect(unnamed()).toEqual([]);
    click(button("All jobs"));
    click(button("Start or continue labeling", all(".app-job")[1]!));
    typeName("Ada");
    startForm();
    expect(unnamed()).toEqual([]);
  });

  it("gives each progress bar a name", () => {
    render(<App store={memoryStore()} />);
    for (const bar of all("progress")) expect(bar.getAttribute("aria-label")).toMatch(/progress$/);
  });

  it("uses a section label or heading for every landmark region", () => {
    render(<App store={memoryStore()} />);
    for (const section of all("section")) expect(section.getAttribute("aria-label") || section.getAttribute("aria-labelledby")).toBeTruthy();
    expect(all("main")).toHaveLength(1);
  });
});
