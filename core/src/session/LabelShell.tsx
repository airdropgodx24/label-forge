import type { ReactNode } from "react";
import type { Job, Pass, Task, TaskType } from "../types";
import { Avatar } from "./Avatar";
import type { KeyValueStore } from "./storage";
import { useLabelSession } from "./useLabelSession";

export interface LabelShellProps {
  job: Job;
  /** Keep this array stable between renders. */
  tasks: readonly Task[];
  taskType: TaskType;
  pass: Pass;
  labelerName: string;
  store?: KeyValueStore;
}

/**
 * Renders the task screen from inside its own component, so any state the app
 * keeps in `renderTask` (hooks included) is reset when the task changes.
 */
function TaskArea({ render }: { render: () => ReactNode }) {
  return <>{render()}</>;
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 10.5l4 4 8-9" />
    </svg>
  );
}

/**
 * The frame every app renders inside (FR-S1): job title, task counter,
 * progress bar, labeler identity, the app's labeling area, and the shared
 * action bar (submit, skip). Enter and S work anywhere on the page (FR-S2);
 * each app's own choice keys are handled by its screen.
 *
 * The header also shows how many tasks are left and that progress is kept in
 * this browser. Both are display only: they restate what the session already
 * does (it saves after every submit and skip).
 */
export function LabelShell(props: LabelShellProps) {
  const { job, taskType } = props;
  const s = useLabelSession(props);
  const { progress, task } = s;

  return (
    <section className="lf-shell" aria-label={`${job.name}, ${taskType.title}`}>
      <header className="lf-header">
        <h1 className="lf-job">{job.name}</h1>
        <p className="lf-tasktype">{taskType.title}</p>
        <div className="lf-who">
          <Avatar name={s.labelerName} pass={s.pass} />
          <p className="lf-identity">
            Labeler: {s.labelerName} (Pass {s.pass})
          </p>
        </div>
        <span className="lf-saved" title="Your labels and your place in the queue are saved in this browser after every submit or skip.">
          <CheckIcon />
          Saved locally
        </span>
        <p className="lf-counter">
          {s.finished ? `All ${progress.total} tasks handled` : `Task ${progress.position} of ${progress.total}`}
        </p>
        <p className="lf-remaining">{s.finished ? "Done" : `${progress.remaining} left`}</p>
        <progress
          className="lf-progress"
          aria-label="Labeling progress"
          max={progress.total}
          value={progress.handled}
        />
      </header>

      <p className="lf-instruction">{taskType.instruction}</p>

      <div className="lf-task">
        {task ? (
          <TaskArea key={task.id} render={() => taskType.renderTask(task, s.setDraft)} />
        ) : (
          <p className="lf-finished">
            {progress.labeled} labeled
            {progress.flagged > 0 ? `, ${progress.flagged} skipped and flagged` : ""}. This pass is finished.
          </p>
        )}
      </div>

      <div className="lf-message" role="status" aria-live="polite">
        {s.message ? <span className={`lf-message-${s.message.kind}`}>{s.message.text}</span> : null}
      </div>

      <footer className="lf-actions">
        <button type="button" className="lf-submit" onClick={s.submit} disabled={!task || !s.canSubmit}>
          Submit <kbd>Enter</kbd>
        </button>
        <button type="button" className="lf-skip" onClick={s.skip} disabled={!task}>
          Skip <kbd>S</kbd>
        </button>
      </footer>
      <p className="lf-shortcuts">Shortcuts: Enter submits, S skips.</p>
    </section>
  );
}
