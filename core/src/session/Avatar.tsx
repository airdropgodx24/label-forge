import type { Pass } from "../types";

/** Up to two initials from a display name: "Ada Lovelace" is "AL", "Grace" is "G". */
export function initials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "");
  return letters.join("").toUpperCase() || "?";
}

/**
 * A round badge with a labeler's initials, coloured by pass so the two
 * labelers are easy to tell apart. It repeats the name that is always written
 * next to it, so it is hidden from screen readers. A pass nobody has started
 * gets an empty dashed circle.
 */
export function Avatar({ name, pass }: { name: string | null; pass: Pass }) {
  if (name === null) {
    return (
      <span className="lf-avatar lf-avatar-empty" aria-hidden="true">
        –
      </span>
    );
  }
  return (
    <span className={`lf-avatar lf-avatar-${pass}`} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
