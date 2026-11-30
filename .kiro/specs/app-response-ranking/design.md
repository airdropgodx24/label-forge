# App 2: Response Ranking — Design

- Registers one TaskType with the core: id "response-ranking", title "Response Ranking".
- Task payload (data/sample-tasks.json): each task has an id, a prompt, and 2 to 4 responses, each with an id and text.
- Screen: the core LabelShell with one app area: the prompt at the top, response cards below in current ranking order. Reorder by arrows or drag, or number keys pressed in ranking order. Long responses scroll inside their card (FR-R3).
- isComplete: every response has a rank position. labelsAgree: the top-ranked response ID is the same in both labels.
- Sample data: 20 to 30 prompt tasks with written responses, prepared for this project.
- Success measure for the Skeleton Crew claim: this app is built against the finished core and changes zero core files. Any core change that turns out to be needed is recorded here with its reason, honestly.

## Build record: core files changed

**Core files changed during this app's build: 0.**

Counted at task 3 (24 Nov 2026) over everything since the commit before App 2 started (`23b8844`, "Spec: tick App 1 task 3"), committed or not. To re-check it later, bound the range to App 2's last commit (`7cb8247`, "Spec: tick App 2 task 3"):

```
git diff --name-only 23b8844 7cb8247 -- core         # nothing
```

Every file App 2 added or changed is under `apps/response-ranking/`, apart from the spec files in `.kiro/specs/app-response-ranking/`. `package.json`, `package-lock.json` and `tsconfig.json` are also unchanged by this app. The core's own test suite, run in full after each task, still passes untouched.

No core change was needed. These are the places where the core's shape made the app work harder, recorded so the cost is visible. None of them blocked the app, and none was changed:

- **`isComplete(label)` cannot see the task.** It cannot check a ranking against the number of responses, so a partial list such as `[r2, r3]` of four responses would pass as finished. The screen therefore reports a label only once every response is placed, and an empty list at every earlier step.
- **A draft cannot be withdrawn.** The session has no way to unset a label after `onChange` has reported one. When the labeler starts over, the screen reports the same empty list, which `isComplete` rejects, so a stale ranking can never be submitted.
- **The shell lists only its own shortcuts.** It shows Enter and S. The ranking keys (1 to 4) are explained by the screen's status line instead.
- **Kappa pools the top response ids across tasks.** The core groups labels into categories using `labelsAgree`, and with the top-choice rule a category is a response id such as `r2`. Ids are positions within each task, so kappa treats "r2" in one task and "r2" in another as the same category. Percent agreement is exact; kappa for rankings is an approximation, which is part of the cost of the top-ranked-only simplification and is why the screen and README state the rule.

## After App 2: the T5.1 polish pass

The count above is for App 2's build and does not change. The visual polish pass (T5.1, commit `1d611fb`) came later and touched four files under `core/`, all presentation components: `JobDashboard.tsx`, `LabelShell.tsx` and `SessionSetup.tsx` changed, and `Avatar.tsx` was added. No logic, scoring, export or queue file changed, and no test under `core/` or the apps was edited. So an unbounded `git diff 23b8844 -- core` now lists those four files. That is the polish pass and not App 2. The same command also lists the files of a later core task, the kappa confidence interval (T7.1, see `label-forge/design.md`). Neither changes the count for App 2's own build, which the bounded command above still shows as nothing.

## Tooling adopted during the polish pass: test on save

During the T5.1 polish pass a Kiro agent hook was adopted: `.kiro/hooks/test-on-save.json`. It is a `PostToolUse` hook on the file-writing tools (`fs_write`, `fs_append`, `str_replace`). Each time the agent saves a TypeScript file under `core/`, `apps/` or `src/` (tests included), it runs `scripts/test-on-save.sh`, which runs the core unit tests (`vitest --run core/`, about one second). It skips anything else, such as specs, CSS and docs. It records every decision and the test output in `node_modules/.cache/labelforge/test-on-save.log`, which git ignores. A failure exits non-zero and prints the failing tests on stderr. It checks only: it runs after the save and cannot block or undo it.

It runs the core tests only, so it guards the one thing this record is about, the core, from app and site edits. The app and site tests still run with `npm test`.

It replaces an earlier `test-core-on-save` hook, added in T2.2, which used the `PostFileSave` trigger. Kiro Web does not run file-save triggers (only Prompt Submit, Agent Stop, Session Start, Pre Tool Use and Post Tool Use), so that hook could never fire in a Web session. It was checked against the docs and replaced, not left alongside. In the IDE and CLI, `PostFileSave` would also work, so the trigger can be switched if the project moves there.

### Kiro CLI task record

Supplied by the project owner, who ran it on their own machine. It is recorded verbatim. The agent did not run it and did not see the raw output.

> CLI task record (run locally on my Windows PC, 30 Nov 2026):
>
> - kiro-cli --version → kiro-cli 3.7.1
> - Command run: kiro-cli chat --v3 --no-interactive --trust-tools=run_command "Run exactly this one shell command from the repository root and change no files: npm run typecheck && npm test. Then print the command's raw output verbatim in a code block, followed by its exit code. Do not summarize or edit the output."
> - Result: Typecheck (tsc --noEmit) passed. npm test: 535 passed, 23 failed out of 558. All 23 failures are in src/testOnSave.test.ts, which invokes scripts/test-on-save.sh (a bash script) — bash is not available under PowerShell, so those hook tests cannot run on Windows. The full suite passes in Kiro's Linux environment.
> - git status --short → clean, no files changed.

Follow-up: the Windows failures above were fixed in commit `888ac09`, which makes the script-running tests in `src/testOnSave.test.ts` skip when `sh` is not available. A Windows re-run after pulling `9635beb` gave 537 passed, 19 skipped and 2 failed: the hook tests skipped as designed, and the two failures were in `src/styles.test.ts`, caused by CRLF line endings in `src/styles.css`. Its CSS parsing looks for `\n}\n`. The test now reads the stylesheet with CRLF converted to LF. That fix was checked on Linux (558 of 558) and on a CRLF copy of the repo (558 of 558), and then on Windows after pulling `cfc606b`, which gave 539 passed, 19 skipped and 0 failed (the skips are the script-running hook tests).
