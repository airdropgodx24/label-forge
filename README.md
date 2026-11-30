# LabelForge

A two-pass human judgment engine that proves labeling quality with agreement stats. Runs entirely in your browser.

**Live app:** https://label-forge-kiroween.netlify.app
**Built for:** Kiroween 2026, Skeleton Crew category

![LabelForge landing page](docs/screenshots/landing.png)

## What it is

LabelForge is the part of every human judgment workflow that everyone rebuilds from scratch: present items, collect structured judgments, run a second independent pass, measure agreement, surface the disagreements, and export clean records.

The skeleton does not care what it judges. Two applications run on it today:

- **Image Preference** (`apps/image-preference/`): two images side by side, pick A, B, or Tie.
- **Response Ranking** (`apps/response-ranking/`): one prompt, 2 to 4 responses, rank them best to worst.

The second application was built with zero changes to the core. Only the task screen is new.

![Labeling a task](docs/screenshots/labeling.png)

## How it works

1. **Label.** Pick a job and label it as Pass 1.
2. **Second pass.** A second labeler (or you, later, under a different name) judges the same items independently.
3. **Agreement.** Percent agreement and Cohen's kappa, computed live, with every disagreement listed task by task.
4. **Export.** Labels as JSONL or CSV, agreement report as JSON.

Everything runs locally in the browser tab. No accounts, no server, no uploads. Sensitive material never leaves the machine.

![Agreement results with Cohen's kappa](docs/screenshots/results.png)

## Architecture

```
core/                 the skeleton: queue, labeling shell, agreement scoring, export
apps/
  image-preference/   task definition + screen + sample data
  response-ranking/   task definition + screen + sample data
src/                  app entry, styles, hook tests
.kiro/                specs, steering, agent hooks (see below)
```

The plugin rule: the core never imports from an app. A new application plugs in as a task definition, one screen, and sample data. It never touches core files.

## Built with Kiro

LabelForge was built spec-first with Kiro. The `/.kiro` directory holds the working record:

- `specs/` — requirements, design, and task lists for the core and each application. The design document carries a running build record, including friction notes where the spec changed because reality pushed back.
- `steering/` — the rules Kiro worked under, including the plugin rule: the core never imports from an app, and each app registers a task type with the core and owns only its screen, its label shape, and its agreement rule.
- `hooks/` — a test-on-save agent hook that runs the core unit tests after the agent saves a TypeScript source file.

Verification: 598 tests, a fresh-clone build outside Kiro's sandbox, independent recomputation of the kappa figures, and full end-to-end runs on the deployed site. A Kiro CLI verification run on the maintainer's own PC is recorded in `.kiro/specs/app-response-ranking/design.md`.

## Run it locally

```
npm ci
npm run dev
npm test
npm run build
```

## Honest boundary

Browser-local means no live multi-user sync and no server pipelines. LabelForge is a workbench for individuals and small teams, not an enterprise platform replacement.

## What's next

More task types (text classification, span highlighting, audio preference, rubric scoring), an adjudication pass that resolves the disagreements the scorer already extracts, and Fleiss' kappa for three or more raters.

## Licence

MIT. See `LICENSE`.
