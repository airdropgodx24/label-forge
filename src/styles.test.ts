import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// The parsing below looks for "\n}\n", so read the stylesheet with LF endings. A Windows checkout may have CRLF.
const css = readFileSync(join(root, "src", "styles.css"), "utf8").replace(/\r\n/g, "\n");
/** Where the site is deployed. The link-preview tags in index.html must use exactly this address. */
const SITE = "https://label-forge-kiroween.netlify.app";
const html = readFileSync(join(root, "index.html"), "utf8");

/** The text between the braces of the first block that starts with `selector`. */
function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`no block for ${selector}`);
  const open = css.indexOf("{", start);
  const end = css.indexOf("\n}\n", open);
  return css.slice(open + 1, end);
}

function tokens(text: string): Record<string, string> {
  return Object.fromEntries([...text.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
}

const light = tokens(block(":root"));
const dark = { ...light, ...tokens(block('[data-theme="dark"]')) };
const themes = { light, dark } as const;

// WCAG 2.x contrast ratio between two 6-digit hex colours.
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** [foreground token, background token, minimum ratio]. 4.5 is WCAG AA for text; 3 is for lines, borders and fills. */
const PAIRS: Array<[string, string, number]> = [
  ["--text", "--bg", 4.5],
  ["--text", "--surface", 4.5],
  ["--text", "--surface-2", 4.5],
  ["--text-muted", "--bg", 4.5],
  ["--text-muted", "--surface", 4.5],
  ["--text-muted", "--surface-2", 4.5],
  ["--link", "--bg", 4.5],
  ["--link", "--surface", 4.5],
  ["--on-accent", "--accent", 4.5], // white text on the gradient's first colour
  ["--on-accent", "--accent-2", 4.5], // and on its second
  ["--ok-text", "--ok-bg", 4.5],
  ["--warn-text", "--warn-bg", 4.5],
  ["--info-text", "--info-bg", 4.5],
  ["--danger-text", "--danger-bg", 4.5],
  ["--diff-text", "--diff-bg", 4.5],
  ["--text", "--diff-bg", 4.5],
  ["--av1-fg", "--av1-bg", 4.5],
  ["--av2-fg", "--av2-bg", 4.5],
  ["--text", "--info-bg", 4.5],
  ["--border-strong", "--surface", 3],
  ["--border-strong", "--bg", 3],
  ["--focus", "--surface", 3],
  ["--focus", "--bg", 3],
  ["--accent-ui", "--surface", 3],
  ["--accent-ui-2", "--surface", 3],
  ["--diff-bar", "--diff-bg", 3],
  ["--fill-start", "--track", 3],
  ["--fill-end", "--track", 3],
];

describe("the stylesheet's design tokens", () => {
  it("defines colour, type, spacing, radius and shadow tokens", () => {
    for (const name of ["--bg", "--surface", "--text", "--accent", "--accent-2", "--gradient", "--text-base", "--text-3xl", "--space-1", "--space-6", "--radius-md", "--radius-pill", "--shadow-md", "--shadow-lift", "--tap"]) {
      expect(light[name], name).toBeDefined();
    }
  });

  it("uses the approved accent: indigo #4f46e5 to violet #7c3aed", () => {
    expect(light["--accent"]).toBe("#4f46e5");
    expect(light["--accent-2"]).toBe("#7c3aed");
    expect(light["--gradient"]).toContain("#4f46e5");
    expect(light["--gradient"]).toContain("#7c3aed");
  });

  it("keeps the smallest tap target at 44px or more", () => {
    expect(light["--tap"]).toBe("2.75rem");
    expect(parseFloat(light["--tap"]!) * 16).toBeGreaterThanOrEqual(44);
  });

  it("uses a variable for every colour, and writes raw colours only in the token blocks", () => {
    const outside = css.replace(/(:root|\[data-theme="dark"\]) \{[\s\S]*?\n\}\n/g, "");
    expect(outside.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
    expect(outside.match(/\brgba?\(/g) ?? []).toEqual([]);
  });

  it("only uses variables that are defined", () => {
    const used = new Set([...css.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]!));
    const missing = [...used].filter((name) => !(name in light) && !["--pos"].includes(name));
    expect(missing).toEqual([]);
  });
});

describe("dark mode is driven by the variables alone", () => {
  it("overrides every colour token except the brand accent, which is the same in both themes", () => {
    const colourTokens = Object.entries(light)
      .filter(([, v]) => /^#[0-9a-fA-F]{6}$/.test(v))
      .map(([k]) => k);
    const darkOwn = tokens(block('[data-theme="dark"]'));
    const notOverridden = colourTokens.filter((k) => !(k in darkOwn));
    expect(notOverridden.sort()).toEqual(["--accent", "--accent-2", "--on-accent"]);
  });

  it("changes no property except custom properties and the colour scheme", () => {
    const text = block('[data-theme="dark"]');
    const declarations = [...text.matchAll(/^\s*([a-z-]+):/gm)].map((m) => m[1]);
    expect(declarations.filter((d) => !d!.startsWith("--") && d !== "color-scheme")).toEqual([]);
  });
});

describe("contrast passes in both themes (WCAG AA)", () => {
  for (const [theme, values] of Object.entries(themes)) {
    describe(theme, () => {
      it.each(PAIRS)("%s on %s is at least %s:1", (fg, bg, min) => {
        const a = values[fg];
        const b = values[bg];
        expect(a, fg).toMatch(/^#[0-9a-fA-F]{6}$/);
        expect(b, bg).toMatch(/^#[0-9a-fA-F]{6}$/);
        expect(contrast(a!, b!), `${theme}: ${fg} ${a} on ${bg} ${b}`).toBeGreaterThanOrEqual(min);
      });
    });
  }
});

describe("keyboard focus, motion and shortcuts", () => {
  it("has a visible focus ring for every interactive element, and a stronger one on the primary button", () => {
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline:\s*3px solid var\(--focus\)/);
    expect(css).toMatch(/\.lf-submit:focus-visible[\s\S]*?\{[^}]*outline:\s*3px solid var\(--focus\)/);
  });

  it("switches themes without fading, so dark text is never on a dark background mid-switch", () => {
    expect(css).toMatch(/\[data-theme-switching\] \*,[\s\S]*?\{[^}]*transition:\s*none\s*!important/);
  });

  it("respects a request for less motion", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation-duration/);
  });

  it("draws keyboard hints as plain text, not key chips", () => {
    const rule = css.match(/\nkbd \{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toMatch(/background:\s*none/);
    expect(rule).toMatch(/border:\s*0/);
  });

  it("keeps the old shortcuts line for screen readers only", () => {
    expect(css).toMatch(/\.sr-only,\s*\.lf-shortcuts\s*\{[^}]*clip:\s*rect\(0 0 0 0\)/);
  });

  it("is mobile first: base rules are the phone layout and wider layouts come from min-width queries", () => {
    expect(css).toContain("@media (min-width: 40rem)");
    expect(css).not.toMatch(/@media \(max-width/);
  });
});

describe("the page's head (title, icon and link previews)", () => {
  const meta = (attr: "name" | "property", key: string) =>
    html.match(new RegExp(`<meta ${attr}="${key}"[^>]*content="([^"]*)"`))?.[1];

  it("has a descriptive title and description", () => {
    expect(html).toMatch(/<title>LabelForge: [^<]{10,}<\/title>/);
    expect(meta("name", "description")).toMatch(/two-pass/i);
    expect(meta("name", "description")!.length).toBeLessThan(320);
  });

  it("links a favicon and a touch icon that exist", () => {
    expect(html).toMatch(/<link rel="icon" href="\/favicon\.svg" type="image\/svg\+xml"/);
    expect(html).toMatch(/<link rel="apple-touch-icon" href="\/apple-touch-icon\.png"/);
    expect(existsSync(join(root, "public", "favicon.svg"))).toBe(true);
    expect(existsSync(join(root, "public", "apple-touch-icon.png"))).toBe(true);
  });

  it("has Open Graph and Twitter card tags for link previews", () => {
    expect(meta("property", "og:type")).toBe("website");
    expect(meta("property", "og:title")).toMatch(/LabelForge/);
    expect(meta("property", "og:description")).toBeTruthy();
    expect(meta("property", "og:url")).toBe(`${SITE}/`);
    expect(meta("property", "og:image")).toBe(`${SITE}/og-image.png`);
    expect(meta("property", "og:image:width")).toBe("1200");
    expect(meta("property", "og:image:height")).toBe("630");
    expect(meta("property", "og:image:alt")).toBeTruthy();
    expect(meta("name", "twitter:card")).toBe("summary_large_image");
    expect(meta("name", "twitter:image")).toBe(meta("property", "og:image"));
  });

  it("points every absolute URL in the page at the deployed site, and none at the old GitHub Pages address", () => {
    const urls = [...html.matchAll(/(?:content|href|src)="(https?:\/\/[^"]+)"/g)].map((m) => m[1]!);
    expect(urls.length).toBeGreaterThanOrEqual(3); // og:url, og:image, twitter:image
    for (const url of urls) expect(url.startsWith(`${SITE}/`), url).toBe(true);
    expect(html).not.toContain("github.io");
  });

  it("ships a preview image that is really 1200 by 630", () => {
    const png = readFileSync(join(root, "public", "og-image.png"));
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
    expect(png.length).toBeLessThan(300_000);
  });

  it("sets the theme before the first paint, so dark mode does not flash white", () => {
    const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? "";
    expect(script).toContain('"labelforge-theme"');
    expect(script).toContain("prefers-color-scheme: dark");
    expect(script).toContain('setAttribute("data-theme"');
    expect(html.indexOf("<script>")).toBeLessThan(html.indexOf('<div id="root">'));
  });
});

describe("inline styles are limited to a short, named list", () => {
  /** Every `style=` left in a presentation component, and why. Anything new fails this test. */
  const ALLOWED: Record<string, number> = {
    // Layout rules the existing tests assert on the element itself (jsdom has no stylesheet).
    "apps/image-preference/src/ImagePreferenceScreen.tsx": 3, // image box (x2: image and placeholder), and the two-column grid
    "apps/response-ranking/src/ResponseRankingScreen.tsx": 3, // scroll box, prompt line breaks, dragged card opacity
    // A value computed per element: where kappa falls on the scale.
    "core/src/session/JobDashboard.tsx": 1,
  };
  const files = [
    "core/src/session/LabelShell.tsx",
    "core/src/session/JobDashboard.tsx",
    "core/src/session/SessionSetup.tsx",
    "core/src/session/Avatar.tsx",
    "apps/image-preference/src/ImagePreferenceScreen.tsx",
    "apps/response-ranking/src/ResponseRankingScreen.tsx",
    "src/App.tsx",
    "src/JobList.tsx",
    "src/Footer.tsx",
    "src/Logo.tsx",
    "src/ThemeToggle.tsx",
    "src/LabelErrorBoundary.tsx",
  ];

  it.each(files)("%s", (file) => {
    const count = (readFileSync(join(root, file), "utf8").match(/\bstyle=\{/g) ?? []).length;
    expect(count).toBe(ALLOWED[file] ?? 0);
  });
});
