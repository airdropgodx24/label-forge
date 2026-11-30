import { useMemo } from "react";
import { summarizeJob, type DashboardJob, type JobSummary, type KeyValueStore, type PassSummary } from "../core/src/session";
import { Avatar } from "../core/src/session/Avatar";
import { Logo } from "./Logo";

interface Props {
  jobs: readonly DashboardJob[];
  store: KeyValueStore;
  onLabel(entry: DashboardJob): void;
  onResults(entry: DashboardJob): void;
}

function passLine(pass: 1 | 2, p: PassSummary | null): string {
  if (!p) return `Pass ${pass}: not started.`;
  const parts = [`${p.labeled} of ${p.total} labeled`];
  if (p.flagged > 0) parts.push(`${p.flagged} skipped and flagged`);
  return `Pass ${pass} (${p.labelerName}): ${parts.join(", ")}.`;
}

type Status = { kind: "idle" | "progress" | "complete" | "problem"; label: string };

/** Where a job stands: complete once both passes have no tasks left, in progress once either has started. */
function statusOf(summary: JobSummary): Status {
  if (summary.problems.length > 0) return { kind: "problem", label: "Needs attention" };
  const { pass1, pass2 } = summary;
  if (pass1 && pass2 && pass1.remaining === 0 && pass2.remaining === 0) return { kind: "complete", label: "Complete" };
  if (pass1 || pass2) return { kind: "progress", label: "In progress" };
  return { kind: "idle", label: "Not started" };
}

const STEPS = [
  { title: "Label", text: "Work through the tasks one at a time, with keyboard shortcuts. Skip any you cannot judge." },
  { title: "Second pass", text: "A second labeler repeats the job under a different name, without seeing the first answers." },
  { title: "Agreement", text: "Get percent agreement and Cohen's kappa, review the disagreements, then export the labels." },
];

/** Moves to the job cards: a smooth scroll, and focus there so keyboard users land in the right place. */
function goToJobs(e: React.MouseEvent<HTMLAnchorElement>) {
  const target = document.getElementById("jobs");
  if (!target) return;
  e.preventDefault();
  target.scrollIntoView?.({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  target.focus({ preventScroll: true });
}

/** The landing view: what LabelForge is, how it works, and every job it offers, with where each pass stands. */
export function JobList({ jobs, store, onLabel, onResults }: Props) {
  // Read from storage when the list is shown, so coming back from labeling is up to date.
  const summaries = useMemo(() => jobs.map((entry) => summarizeJob(entry, store)), [jobs, store]);

  return (
    <div className="app-jobs">
      <header className="app-hero">
        <h1 className="app-hero-brand">
          <Logo size={52} />
          LabelForge
        </h1>
        <p className="app-pitch">
          Two-pass human judgment, proven with agreement stats. No accounts, no server, your data never leaves this browser.
        </p>
        <a className="btn btn-primary app-cta" href="#jobs" onClick={goToJobs}>
          Start labeling
        </a>
        <p className="app-trust">Runs 100% locally · Free · Open source</p>
      </header>

      <section className="app-how" aria-labelledby="how-title">
        <h2 id="how-title" className="app-section-title">
          How it works
        </h2>
        <ol className="app-steps">
          {STEPS.map((step, i) => (
            <li key={step.title} className="app-step">
              <span className="app-step-num" aria-hidden="true">
                {i + 1}
              </span>
              <span className="app-step-title">{step.title}</span>
              <span className="app-step-text">{step.text}</span>
            </li>
          ))}
        </ol>
      </section>

      <section id="jobs" className="app-jobs-section" aria-labelledby="jobs-title" tabIndex={-1}>
        <h2 id="jobs-title" className="app-section-title">
          Pick a job
        </h2>
        <div className="app-job-list">
          {jobs.map((entry, i) => {
            const summary = summaries[i]!;
            const status = statusOf(summary);
            return (
              <section key={entry.job.id} className="app-job" aria-label={entry.job.name}>
                <div className="app-job-head">
                  <h2>{entry.job.name}</h2>
                  <span className={`app-pill app-pill-${status.kind}`}>{status.label}</span>
                </div>
                <p className="app-job-meta">
                  {entry.taskType.title}, {entry.tasks.length} tasks
                </p>
                <p className="app-job-instr">{entry.taskType.instruction}</p>
                <ul className="app-passes">
                  {([1, 2] as const).map((pass) => {
                    const p = pass === 1 ? summary.pass1 : summary.pass2;
                    return (
                      <li key={pass} className="app-passrow">
                        <Avatar name={p?.labelerName ?? null} pass={pass} />
                        <span className="app-pass">{passLine(pass, p)}</span>
                        <progress aria-label={`Pass ${pass} progress`} max={entry.tasks.length} value={p ? p.labeled + p.flagged : 0} />
                      </li>
                    );
                  })}
                </ul>
                {summary.problems.map((problem) => (
                  <p key={problem} role="alert">
                    {problem}
                  </p>
                ))}
                <div className="app-job-actions">
                  <button type="button" className="btn-primary app-label" onClick={() => onLabel(entry)}>
                    Start or continue labeling
                  </button>
                  <button type="button" className="app-results" onClick={() => onResults(entry)}>
                    View results
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      </section>
    </div>
  );
}
