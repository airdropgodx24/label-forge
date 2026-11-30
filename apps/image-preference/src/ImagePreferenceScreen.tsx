import { useEffect, useState, type CSSProperties } from "react";
import type { Task } from "../../../core/src/types";
import { DEFAULT_INSTRUCTION, readPayload, resolveImageSrc, type ImagePreferenceValue } from "./payload";

/**
 * The only inline styles left on this screen. Each is a layout rule that must
 * hold for the screen to meet FR-I1 whatever stylesheet is loaded (A and B at
 * one consistent size), and the existing tests check them on the element.
 * Everything else about the look is in the site's stylesheet.
 */
const IMAGE_BOX: CSSProperties = {
  width: "100%",
  aspectRatio: "8 / 5",
  boxSizing: "border-box",
  objectFit: "contain",
};

const CHOICES: ReadonlyArray<{ value: ImagePreferenceValue; label: string; key: string }> = [
  { value: "A", label: "A", key: "1" },
  { value: "B", label: "B", key: "2" },
  { value: "tie", label: "Tie", key: "3" },
];

/** True when the key press came from a field where the labeler is typing. */
function isTyping(target: EventTarget | null): boolean {
  const el = target as Partial<HTMLElement> | null;
  if (!el || typeof el.tagName !== "string") return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName.toUpperCase();
  return tag === "TEXTAREA" || tag === "SELECT" || (tag === "INPUT" && !["button", "checkbox", "radio"].includes((el as HTMLInputElement).type));
}

/**
 * One image, or a plain-text placeholder if it cannot be loaded (FR-I3).
 * A failed image never breaks the session: the labeler can still pick, or skip.
 */
function ImageBox({ which, src }: { which: "A" | "B"; src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div
        className="ip-placeholder"
        role="img"
        aria-label={`Image ${which} could not be loaded`}
        style={IMAGE_BOX}
      >
        Image {which} could not be loaded.
      </div>
    );
  }
  return <img className="ip-image" src={src} alt={`Image ${which}`} style={IMAGE_BOX} onError={() => setFailed(true)} />;
}

/**
 * The Image Preference task screen (FR-I1 to FR-I3): the job's instruction
 * line above two images side by side, labeled A and B, and the choices A, B
 * and Tie. Keys 1, 2 and 3 pick A, B and Tie. The pick is the label.
 *
 * Enter (submit) and S (skip) belong to the core shell and are not handled here.
 */
export function ImagePreferenceScreen({
  task,
  onChange,
  imageBase = "",
}: {
  task: Task;
  onChange: (value: ImagePreferenceValue) => void;
  /** Where relative image paths start, for an app served from a sub-path. */
  imageBase?: string;
}) {
  const [picked, setPicked] = useState<ImagePreferenceValue | null>(null);
  const payload = readPayload(task.payload);
  const labelable = payload !== null;

  const pick = (value: ImagePreferenceValue) => {
    setPicked(value);
    onChange(value);
  };

  useEffect(() => {
    if (!labelable) return; // a task with no images cannot be labeled, by key or by click
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return;
      const choice = CHOICES.find((c) => c.key === e.key);
      if (!choice) return;
      e.preventDefault();
      setPicked(choice.value);
      onChange(choice.value);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onChange, labelable]);

  if (!payload) {
    return (
      <p className="ip-problem" role="alert">
        This task is missing its images, so it cannot be labeled. Skip it.
      </p>
    );
  }

  return (
    <div className="ip-screen">
      <p className="ip-instruction">{payload.instruction || DEFAULT_INSTRUCTION}</p>

      <div className="ip-images" style={{ gridTemplateColumns: "1fr 1fr" }}>
        {(["A", "B"] as const).map((which) => {
          const ref = which === "A" ? payload.imageA : payload.imageB;
          const src = resolveImageSrc(ref, imageBase);
          return (
            <figure key={`${which}:${src}`} className={`ip-option ip-option-${which}`}>
              <figcaption className="ip-label">{which}</figcaption>
              <ImageBox which={which} src={src} />
            </figure>
          );
        })}
      </div>

      <div className="ip-choices" role="radiogroup" aria-label="Your pick">
        {CHOICES.map((c) => (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={picked === c.value}
            className={`ip-choice ip-choice-${c.value}${picked === c.value ? " ip-choice-picked" : ""}`}
            onClick={() => pick(c.value)}
          >
            {c.label} <kbd>{c.key}</kbd>
          </button>
        ))}
      </div>

      <p className="ip-hint">Use keys 1 to 3 to choose. Enter submits, S skips.</p>
    </div>
  );
}
