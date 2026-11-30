import { useId } from "react";

/**
 * The LabelForge mark: two rings for the two labeling passes, with the part
 * they share filled in. That overlap is the agreement. It carries no text of
 * its own (the wordmark sits next to it), so it is hidden from screen readers.
 */
export function Logo({ size = 28 }: { size?: number }) {
  const id = useId();
  const gradient = `${id}-g`;
  const clip = `${id}-c`;
  return (
    <svg className="app-mark" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4f46e5" />
          <stop offset="1" stopColor="#7c3aed" />
        </linearGradient>
        <clipPath id={clip}>
          <circle cx="25" cy="32" r="14" />
        </clipPath>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${gradient})`} />
      <circle cx="25" cy="32" r="14" fill="none" stroke="#fff" strokeWidth="4" />
      <circle cx="39" cy="32" r="14" fill="none" stroke="#fff" strokeWidth="4" />
      <circle cx="39" cy="32" r="14" fill="#fff" clipPath={`url(#${clip})`} />
    </svg>
  );
}
