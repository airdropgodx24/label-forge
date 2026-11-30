import { useMemo, type CSSProperties } from "react";
import { buildExport, buildRecords, downloadFile, recordsToJsonl, type ExportFile } from "../export";
import type { AgreementReport } from "../scoring";
import { Avatar } from "./Avatar";
import {
  describeKappaInterval,
  formatLabel,
  kappaBand,
  summarizeJob,
  type DashboardJob,
  type JobSummary,
  type PassSummary,
} from "./jobSummary";
import { browserStore, type KeyValueStore } from "./storage";

export interface JobDashboardProps {
  jobs: readonly DashboardJob[];
  /** Defaults to the browser's localStorage. */
  store?: KeyValueStore;
  /** Defaults to a browser download. Replace it to capture files in tests. */
  onDownload?: (file: ExportFile) => void;
}

function passLine(pass: 1 | 2, p: PassSummary | null): string {
  if (!p) return `Pass ${pass}: not started.`;
  const parts = [`${p.labeled} of ${p.total} labeled`];
  if (p.flagged > 0) parts.push(`${p.flagged} skipped and flagged`);
  if (p.remaining > 0) parts.push(`${p.remaining} to go`);
  return `Pass ${pass} (${p.labelerName}): ${parts.join(", ")}.`;
}

function percent(n: number): string {
  return `${Number(n.toFixed(1))}%`;
}

function PassProgress({ pass, summary }: { pass: 1 | 2; summary: PassSummary | null }) {
  return (
    <li className="lf-pass">
      <Avatar name={summary?.labelerName ?? null} pass={pass} />
      <span className="lf-pass-text">{passLine(pass, summary)}</span>
      {summary ? (
        <progress
          className="lf-progress"
          aria-label={`Pass ${pass} progress`}
          max={summary.total}
          value={summary.labeled + summary.flagged}
        />
      ) : null}
    </li>
  );
}

/** The kappa bands as they appear along the scale, from the lowest to the highest. */
const SCALE_BANDS = ["Slight", "Fair", "Moderate", "Substantial", "Almost perfect"] as const;

type Tone = "bad" | "low" | "mid" | "high";

/**
 * What the kappa band means for the labeler, and what to do next. The band
 * comes from the same `kappaBand` that words the one-line reading, so the two
 * can never disagree.
 */
export function adviceFor(kappa: number | null): { tone: Tone; text: string } {
  if (kappa === null) {
    return { tone: "mid", text: "Kappa could not be worked out for this data. Use the percent agreement, and review the disagreements." };
  }
  switch (kappaBand(kappa)) {
    case "less than chance agreement":
      return { tone: "bad", text: "Less than chance agreement. The labelers disagree more than guessing would. Revisit the guidelines before you rely on these labels." };
    case "slight agreement":
      return { tone: "low", text: "Slight agreement. Review the disagreements before exporting." };
    case "fair agreement":
      return { tone: "low", text: "Fair agreement. Review the disagreements and tighten the guidelines before exporting." };
    case "moderate agreement":
      return { tone: "mid", text: "Moderate agreement. Check the disagreements; the labels are usable with care." };
    case "substantial agreement":
      return { tone: "high", text: "Substantial agreement. These labels are reliable enough to export." };
    default:
      return { tone: "high", text: "Almost perfect agreement. Safe to export." };
  }
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Where kappa sits along a 0 to 1 scale, as a percentage. Below 0 sits at the left edge. */
export function scalePosition(kappa: number): number {
  return Math.min(1, Math.max(0, kappa)) * 100;
}

function KappaScale({ kappa }: { kappa: number }) {
  const band = capitalize(kappaBand(kappa));
  return (
    <div
      className="lf-scale"
      role="img"
      aria-label={`Kappa ${kappa.toFixed(2)} on a scale from slight to almost perfect agreement: ${band}`}
      style={{ "--pos": `${scalePosition(kappa)}%` } as CSSProperties}
    >
      <div className="lf-scale-track">
        <span className="lf-scale-fill" />
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={`lf-scale-tick lf-scale-tick-${n}`} />
        ))}
        <span className="lf-scale-marker" />
        <span className="lf-scale-value">{kappa.toFixed(2)}</span>
      </div>
      <div className="lf-scale-labels" aria-hidden="true">
        {SCALE_BANDS.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      {kappa < 0 ? <p className="lf-scale-below">Below the scale: less agreement than chance alone would give.</p> : null}
    </div>
  );
}

/**
 * A label as plain text, with the part that is scored picked out: the whole
 * value for a single pick, and the first (top-ranked) item of a ranking. The
 * text is the same as `formatLabel`, so only the look changes.
 */
function LabelValue({ value }: { value: unknown }) {
  if (Array.isArray(value) && value.length > 0) {
    const rest = value.slice(1).map(formatLabel);
    return (
      <>
        <strong className="lf-top">{formatLabel(value[0])}</strong>
        {rest.length > 0 ? ` > ${rest.join(" > ")}` : ""}
      </>
    );
  }
  return <strong className="lf-top">{formatLabel(value)}</strong>;
}

/** The first line of the labels file, as it would be exported now. Null if there is nothing to export. */
function sampleExportLine(entry: DashboardJob, summary: JobSummary): string | null {
  if (summary.problems.length > 0) return null;
  try {
    const { records } = buildRecords({
      job: summary.job,
      taskType: entry.taskType,
      pass1: summary.pass1?.labels ?? [],
      pass2: summary.pass2?.labels ?? [],
    });
    const first = records[0];
    return first ? recordsToJsonl([first]).trimEnd() : null;
  } catch {
    return null;
  }
}

function Scores({ report }: { report: AgreementReport }) {
  const band = report.kappa === null ? "Not defined" : capitalize(kappaBand(report.kappa));
  const interval = describeKappaInterval(report);
  return (
    <dl className="lf-scores">
      <div className="lf-tile lf-tile-kappa">
        <dt>Cohen&apos;s kappa</dt>
        <dd className="lf-kappa">{report.kappa === null ? "n/a" : report.kappa.toFixed(2)}</dd>
        <dd className="lf-tile-sub">{band}</dd>
        {interval ? <dd className="lf-ci">{interval}</dd> : null}
      </div>
      <div className="lf-tile">
        <dt>Percent agreement</dt>
        <dd className="lf-percent">{report.percentAgreement === null ? "n/a" : percent(report.percentAgreement)}</dd>
      </div>
      <div className="lf-tile">
        <dt>Tasks agreed</dt>
        <dd className="lf-agreed">
          {report.agreedCount} of {report.totalDoubleLabeled}
        </dd>
      </div>
    </dl>
  );
}

function JobCard({ entry, summary, onDownload }: { entry: DashboardJob; summary: JobSummary; onDownload: (f: ExportFile) => void }) {
  const { job, pass1, pass2, report, problems } = summary;
  const hasLabels = (pass1?.labels.length ?? 0) + (pass2?.labels.length ?? 0) > 0;
  const canExportLabels = hasLabels && problems.length === 0;
  const canExportAgreement = !!report && report.totalDoubleLabeled > 0;
  const compared = !!report && report.totalDoubleLabeled > 0;
  const sampleLine = useMemo(() => sampleExportLine(entry, summary), [entry, summary]);

  const download = (pick: (b: ReturnType<typeof buildExport>["files"]) => ExportFile) => () =>
    onDownload(
      pick(
        buildExport({
          job,
          taskType: entry.taskType,
          pass1: pass1?.labels ?? [],
          pass2: pass2?.labels ?? [],
        }).files,
      ),
    );

  return (
    <section className="lf-dashboard-job" aria-label={job.name}>
      <h2 className="lf-job">{job.name}</h2>
      <p className="lf-tasktype">{summary.taskTypeTitle}</p>

      <ul className="lf-passes">
        <PassProgress pass={1} summary={pass1} />
        <PassProgress pass={2} summary={pass2} />
      </ul>

      {problems.map((p) => (
        <p key={p} className="lf-problem" role="alert">
          {p}
        </p>
      ))}

      <p className="lf-agreement">{summary.reading}</p>
      {compared ? (
        <>
          <Scores report={report} />
          {report.kappa !== null ? <KappaScale kappa={report.kappa} /> : null}
          <p className={`lf-advice lf-advice-${adviceFor(report.kappa).tone}`}>{adviceFor(report.kappa).text}</p>
        </>
      ) : null}

      {report && report.disagreements.length > 0 ? (
        <div className="lf-table-wrap">
          <table className="lf-disagreements">
            <caption>Disagreements ({report.disagreements.length})</caption>
            <thead>
              <tr>
                <th scope="col">Task</th>
                <th scope="col">Pass 1 ({pass1?.labelerName})</th>
                <th scope="col">Pass 2 ({pass2?.labelerName})</th>
              </tr>
            </thead>
            <tbody>
              {report.disagreements.map((d) => (
                <tr key={d.taskId}>
                  <td>{d.taskId}</td>
                  <td>
                    <LabelValue value={d.pass1.value} />
                  </td>
                  <td>
                    <LabelValue value={d.pass2.value} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="lf-exports">
        <button type="button" disabled={!canExportLabels} onClick={download((f) => f.labelsJsonl)}>
          Download labels (JSONL)
        </button>
        <button type="button" disabled={!canExportLabels} onClick={download((f) => f.labelsCsv)}>
          Download labels (CSV)
        </button>
        <button type="button" disabled={!canExportAgreement} onClick={download((f) => f.agreementJson)}>
          Download agreement (JSON)
        </button>
        <button type="button" disabled={!canExportAgreement} onClick={download((f) => f.agreementCsv)}>
          Download agreement (CSV)
        </button>
      </div>

      {sampleLine ? (
        <figure className="lf-sample">
          <figcaption>Sample line from the labels file (JSONL)</figcaption>
          <pre>
            <code>{sampleLine}</code>
          </pre>
        </figure>
      ) : null}
    </section>
  );
}

/**
 * Lists jobs with their progress per pass, the agreement summary in plain
 * English, the disagreement list, and the export buttons (FR-A3, FR-A4,
 * FR-E1). It reads what the sessions saved in local storage when it renders,
 * so show it fresh after labeling. Shared by every app: it only uses the
 * task type's title and rules.
 *
 * The scores come first: Cohen's kappa as the large tile, then percent
 * agreement and the count, a scale showing where kappa falls, and a plain
 * sentence about what to do next. Each listed disagreement is a real difference,
 * so every row is highlighted, and the part that is scored is picked out.
 */
export function JobDashboard({ jobs, store, onDownload = downloadFile }: JobDashboardProps) {
  const kv = useMemo(() => store ?? browserStore(), [store]);
  const summaries = useMemo(() => jobs.map((entry) => summarizeJob(entry, kv)), [jobs, kv]);

  if (jobs.length === 0) return <p className="lf-dashboard-empty">No jobs yet.</p>;

  return (
    <div className="lf-dashboard">
      <h1>{jobs.length === 1 ? "Results" : "Jobs"}</h1>
      {jobs.map((entry, i) => (
        <JobCard key={entry.job.id} entry={entry} summary={summaries[i]!} onDownload={onDownload} />
      ))}
    </div>
  );
}
