import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(root, "scripts", "test-on-save.sh");
const hookFile = join(root, ".kiro", "hooks", "test-on-save.json");

/**
 * The hook script is POSIX sh and the hook runs it with `sh`, so the tests that execute it need an `sh` on
 * the PATH. A stock Windows machine has none, so those tests skip there (they are reported as skipped, not
 * failed). The hook only runs in Kiro's Linux environment. Checks that only read files still run everywhere.
 */
const hasSh = (() => {
  const probe = spawnSync("sh", ["-c", "echo ok"], { encoding: "utf8" });
  return probe.status === 0 && probe.stdout.trim() === "ok";
})();

const hook = JSON.parse(readFileSync(hookFile, "utf8")) as {
  version: string;
  hooks: Array<{ name: string; trigger: string; matcher: string; description: string; action: { type: string; command: string; timeout?: number } }>;
};

describe("the test-on-save hook file", () => {
  const h = hook.hooks[0]!;

  it("is a single v1 hook in Kiro's JSON format", () => {
    expect(hook.version).toBe("v1");
    expect(hook.hooks).toHaveLength(1);
    expect(h.name).toBe("Test on save");
    expect(h.action.type).toBe("command");
    expect(h.action.timeout).toBeGreaterThan(0);
  });

  it("uses PostToolUse, the trigger Kiro Web runs after a tool call (the file-save trigger is IDE and CLI only)", () => {
    expect(h.trigger).toBe("PostToolUse");
  });

  it("matches the agent's file-writing tools, and no others", () => {
    const re = new RegExp(h.matcher);
    for (const tool of ["fs_write", "fs_append", "str_replace"]) expect(re.test(tool), tool).toBe(true);
    for (const tool of ["read_file", "execute_bash", "delete_file", "grep_search", "fs_write2", "my_fs_write"]) expect(re.test(tool), tool).toBe(false);
  });

  it("runs a script that exists and can be run", () => {
    expect(h.action.command).toContain("scripts/test-on-save.sh");
    expect(existsSync(script)).toBe(true);
    // Windows has no execute bit to check; the script runs on Linux, where it is checked.
    if (process.platform !== "win32") expect(statSync(script).mode & 0o111).not.toBe(0);
  });

  it("is the only hook in the repo, so a save never starts two test runs", () => {
    expect(readdirSync(join(root, ".kiro", "hooks")).sort()).toEqual(["test-on-save.json"]);
  });
});

describe.skipIf(!hasSh)("scripts/test-on-save.sh decides from the saved path", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  /** Runs the script in dry-run mode, so no tests are started, with the given hook input. */
  function run(input: string) {
    const dir = mkdtempSync(join(tmpdir(), "test-on-save-"));
    dirs.push(dir);
    const log = join(dir, "run.log");
    const result = spawnSync("sh", [script], { input, encoding: "utf8", env: { ...process.env, TEST_ON_SAVE_DRY_RUN: "1", TEST_ON_SAVE_LOG: log } });
    return { code: result.status, out: result.stdout.trim(), log: existsSync(log) ? readFileSync(log, "utf8") : "" };
  }
  const saved = (path: string, tool = "fs_write") => JSON.stringify({ tool_name: tool, tool_input: { path } });

  it.each([
    ["core/src/queue/TaskQueue.ts"],
    ["/projects/sandbox/label-forge/core/src/session/LabelShell.tsx"],
    ["apps/response-ranking/src/ranking.ts"],
    ["apps/image-preference/tests/endToEnd.test.tsx"],
    ["src/App.tsx"],
    ["core/tests/helpers.ts"],
  ])("runs the core tests after a save of %s", (path) => {
    const r = run(saved(path));
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/would run the core unit tests/);
    expect(r.log).toContain("would run: npx vitest --run core/");
  });

  it.each([
    [".kiro/specs/label-forge/tasks.md"],
    ["README.md"],
    ["src/styles.css"],
    ["index.html"],
    ["package.json"],
    ["public/og-image.png"],
    ["scripts/test-on-save.sh"],
    ["apps/image-preference/data/sample-tasks.json"],
    ["node_modules/some-package/src/index.ts"],
    ["core/src/session/Avatar.js"],
  ])("does nothing after a save of %s", (path) => {
    const r = run(saved(path));
    expect(r.code).toBe(0);
    expect(r.out).toBe("test-on-save: skipped (not a source file)");
    expect(r.log).toContain("skipped, not a source file");
    expect(r.log).not.toContain("would run");
  });

  it("reads the path whatever the tool calls it", () => {
    for (const key of ["path", "file_path", "filePath", "targetFile"]) {
      const r = run(JSON.stringify({ tool_input: { [key]: "core/src/types.ts" } }));
      expect(r.out, key).toMatch(/would run/);
    }
  });

  it("checks to be safe when it cannot find a path at all", () => {
    for (const input of ["", "{}", "not json", JSON.stringify({ tool_name: "fs_write" })]) {
      const r = run(input);
      expect(r.code).toBe(0);
      expect(r.out, JSON.stringify(input)).toMatch(/no saved path in the hook input/);
    }
  });

  it("logs every decision with a timestamp", () => {
    const r = run(saved("src/App.tsx"));
    expect(r.log).toMatch(/^=== \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z test-on-save: source file saved: src\/App\.tsx/);
  });
});
