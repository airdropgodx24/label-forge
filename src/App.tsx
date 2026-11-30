import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  JobDashboard,
  LabelShell,
  SessionSetup,
  browserStore,
  clearSavedSession,
  type DashboardJob,
  type KeyValueStore,
} from "../core/src/session";
import type { Pass } from "../core/src/types";
import { JOBS } from "./jobs";
import { JobList } from "./JobList";
import { Footer } from "./Footer";
import { LabelErrorBoundary } from "./LabelErrorBoundary";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";

type View =
  | { kind: "list" }
  | { kind: "setup"; entry: DashboardJob }
  | { kind: "label"; entry: DashboardJob; pass: Pass; labelerName: string }
  | { kind: "results"; entry: DashboardJob };

interface Props {
  /** The jobs on offer. Defaults to both apps' sample jobs. */
  jobs?: readonly DashboardJob[];
  /** Where progress is saved. Defaults to the browser's localStorage. */
  store?: KeyValueStore;
}

/** The browser's storage, or the reason it cannot be used (blocked storage makes the lookup throw). */
function openStore(): { store: KeyValueStore } | { problem: string } {
  try {
    return { store: browserStore() };
  } catch (err) {
    return { problem: (err as Error).message };
  }
}

/**
 * The row along the top. On the job list it holds only the theme switch (the
 * page's own header carries the brand); on every other screen it holds the
 * brand and the way back.
 */
function TopBar({ children }: { children?: ReactNode }) {
  return (
    <div className="app-top">
      {children ? (
        <nav aria-label="Site" className="app-top-nav">
          <span className="app-brand">
            <Logo size={28} />
            <span className="app-brand-text">LabelForge</span>
          </span>
          {children}
        </nav>
      ) : null}
      <span className="app-top-spacer" />
      <ThemeToggle />
    </div>
  );
}

/**
 * LabelForge, as one page: the job list, and for each job the core's own flow
 * of session setup, the labeling shell, and the dashboard with scores and
 * exports. This only puts the core's components and the apps' sample jobs
 * together; it holds no labeling logic of its own.
 */
export function App({ jobs = JOBS, store: given }: Props) {
  const opened = useMemo(() => (given ? { store: given } : openStore()), [given]);
  const [view, setView] = useState<View>({ kind: "list" });

  // A new screen starts at the top of the page.
  useEffect(() => {
    window.scrollTo?.(0, 0);
  }, [view.kind]);

  const content = (() => {
    if ("problem" in opened) {
      return (
        <>
          <TopBar />
          <p role="alert" className="app-problem">
            LabelForge saves your work in this browser's local storage, and that is not available here ({opened.problem}).
            Allow site data for this page, or try another browser, and reload.
          </p>
        </>
      );
    }
    const { store } = opened;
    const toList = () => setView({ kind: "list" });

    switch (view.kind) {
      case "list":
        return (
          <>
            <TopBar />
            <JobList
              jobs={jobs}
              store={store}
              onLabel={(entry) => setView({ kind: "setup", entry })}
              onResults={(entry) => setView({ kind: "results", entry })}
            />
          </>
        );

      case "setup":
        return (
          <>
            <TopBar>
              <button type="button" onClick={toList}>
                All jobs
              </button>
            </TopBar>
            <SessionSetup
              job={view.entry.job}
              store={store}
              onStart={({ labelerName, pass }) => setView({ kind: "label", entry: view.entry, pass, labelerName })}
            />
          </>
        );

      case "label": {
        const { entry, pass, labelerName } = view;
        return (
          <>
            <TopBar>
              <button type="button" onClick={toList}>
                All jobs
              </button>
              <button type="button" onClick={() => setView({ kind: "results", entry })}>
                View results
              </button>
            </TopBar>
            <LabelErrorBoundary
              what={`${entry.job.name}, Pass ${pass}`}
              onBack={toList}
              onDeleteSaved={() => clearSavedSession(store, entry.job.id, pass)}
            >
              <LabelShell
                job={entry.job}
                tasks={entry.tasks}
                taskType={entry.taskType}
                pass={pass}
                labelerName={labelerName}
                store={store}
              />
            </LabelErrorBoundary>
          </>
        );
      }

      case "results":
        return (
          <>
            <TopBar>
              <button type="button" onClick={toList}>
                All jobs
              </button>
              <button type="button" onClick={() => setView({ kind: "setup", entry: view.entry })}>
                Label this job
              </button>
            </TopBar>
            <JobDashboard jobs={[view.entry]} store={store} />
          </>
        );
    }
  })();

  return (
    <div className="app">
      <a className="app-skip" href="#main">
        Skip to content
      </a>
      <main id="main" className="app-main" tabIndex={-1}>
        {content}
      </main>
      <Footer />
    </div>
  );
}
