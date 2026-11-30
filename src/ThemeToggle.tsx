import { useState } from "react";

type Theme = "light" | "dark";

const KEY = "labelforge-theme";

/** The theme the page is showing now. index.html sets it before the first paint; this reads it back. */
function currentTheme(): Theme {
  const set = document.documentElement.getAttribute("data-theme");
  if (set === "dark" || set === "light") return set;
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/**
 * Light and dark mode. Every colour on the site comes from CSS variables, so
 * this only flips `data-theme` on <html>, and remembers the choice in this
 * browser. Nothing else about the page changes.
 */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(currentTheme);

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    const root = document.documentElement;
    // Colours must change together. A fading background behind text that has already switched
    // would show dark text on a dark surface for a moment, so transitions are off for this frame.
    root.setAttribute("data-theme-switching", "");
    root.setAttribute("data-theme", next);
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => root.removeAttribute("data-theme-switching")));
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // Storage may be blocked. The theme still changes for this visit.
    }
    setTheme(next);
  };

  return (
    <button type="button" className="app-theme" role="switch" aria-checked={theme === "dark"} aria-label="Dark mode" onClick={toggle}>
      {theme === "dark" ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        </svg>
      )}
    </button>
  );
}
