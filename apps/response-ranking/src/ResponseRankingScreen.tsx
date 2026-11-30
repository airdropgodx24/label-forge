import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Task } from "../../../core/src/types";
import { readPayload, type RankingResponse, type ResponseRankingValue } from "./payload";
import { dropCard, initialState, isComplete, moveCard, pressNumber, valueOf, type RankState } from "./ranking";

/** Shown on every task: how the core scores agreement for this app (the top-ranked response only). */
export const AGREEMENT_NOTE = "Agreement between labelers is scored on the top-ranked response only.";

/** What "best" means, shown beside every task so the labeler never has to scroll back to the instruction. */
const RANKING_GUIDE =
  "most helpful, accurate and honest, follows every instruction in the prompt, and stays safe. Length alone is not quality.";

/** A response card shows this much text before it scrolls. The text is never cut. */
const CARD_TEXT_MAX_HEIGHT = 240;

/** True when the key press came from a field where the labeler is typing. */
function isTyping(target: EventTarget | null): boolean {
  const el = target as Partial<HTMLElement> | null;
  if (!el || typeof el.tagName !== "string") return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName.toUpperCase();
  return tag === "TEXTAREA" || tag === "SELECT" || (tag === "INPUT" && !["button", "checkbox", "radio"].includes((el as HTMLInputElement).type));
}

/** Small line icons. They replace text arrows, which some fonts draw as empty boxes. */
function Icon({ name }: { name: "up" | "down" | "grip" }) {
  if (name === "grip") {
    return (
      <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" focusable="false">
        {[7, 13].flatMap((x) => [4.5, 10, 15.5].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" />))}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={name === "up" ? "M5 12.5l5-5 5 5" : "M5 7.5l5 5 5-5"} />
    </svg>
  );
}

/**
 * A response's full text in a box of fixed maximum height. Long text scrolls
 * inside the box (FR-R3); it is never cut off. Line breaks and indentation are
 * kept. The box can be focused, so the keyboard can scroll it.
 *
 * The three inline properties are the scrolling contract and are kept on the
 * element itself, so the text can never be cut off if a stylesheet is missing.
 * The box's className stays exactly "rr-text".
 */
function ResponseText({ text, number }: { text: string; number: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    check();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text]);

  return (
    <>
      <div
        ref={ref}
        className="rr-text"
        role="region"
        aria-label={`Response ${number} text`}
        tabIndex={0}
        style={{ maxHeight: CARD_TEXT_MAX_HEIGHT, overflowY: "auto", whiteSpace: "pre-wrap" }}
      >
        {text === "" ? "(empty response)" : text}
      </div>
      {overflows ? <p className="rr-scroll-hint">Scroll inside the box to read the rest of this response.</p> : null}
    </>
  );
}

function statusText(state: RankState): string {
  const total = state.order.length;
  if (state.placed === 0) {
    return "Not ranked yet. Press the numbers from best to worst, or use the arrows or drag the cards.";
  }
  if (isComplete(state)) {
    return "Ranking complete, best at the top. Press Enter to submit, or change the order.";
  }
  return `Ranked ${state.placed} of ${total}. Press the number of the next best response.`;
}

function Ranker({ responses, onChange }: { responses: RankingResponse[]; onChange: (value: ResponseRankingValue) => void }) {
  const ids = useMemo(() => responses.map((r) => r.id), [responses]);
  const byId = useMemo(() => new Map(responses.map((r, i) => [r.id, { ...r, number: i + 1 }])), [responses]);

  const [state, setState] = useState<RankState>(() => initialState(ids));
  const stateRef = useRef(state); // the key listener reads this, so it never sees an old state
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null); // the card a drag is hovering over
  const [settleId, setSettleId] = useState<string | null>(null); // the card that just moved, for a short settle animation

  /** Every change goes through here: show it, and report the label (empty until the ranking is complete). */
  const commit = useCallback(
    (next: RankState, moved: string | null = null) => {
      stateRef.current = next;
      setState(next);
      setSettleId(moved);
      onChange(valueOf(next));
    },
    [onChange],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return;
      if (!/^[1-9]$/.test(e.key)) return;
      const n = Number(e.key);
      if (n > ids.length) return;
      e.preventDefault();
      const next = pressNumber(stateRef.current, ids, n);
      if (next) commit(next, ids[n - 1] ?? null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [ids, commit]);

  const move = (id: string, delta: -1 | 1) => {
    const next = moveCard(stateRef.current, id, delta);
    if (next) commit(next, id);
  };

  const drop = (toId: string) => {
    if (dragId === null) return;
    const next = dropCard(stateRef.current, dragId, toId);
    const moved = dragId;
    setDragId(null);
    setOverId(null);
    if (next) commit(next, moved);
  };

  const tone = state.placed === 0 ? "idle" : isComplete(state) ? "done" : "partial";

  return (
    <>
      <p className={`rr-status rr-status-${tone}`} role="status">
        {statusText(state)}
      </p>

      <ol className="rr-list" aria-label="Responses, in your ranking order">
        {state.order.map((id, index) => {
          const response = byId.get(id)!;
          const ranked = index < state.placed;
          const classes = ["rr-card"];
          if (ranked) classes.push("rr-card-ranked");
          if (dragId === id) classes.push("rr-card-dragging");
          else if (dragId !== null && overId === id) classes.push("rr-card-over");
          if (settleId === id) classes.push("rr-card-settle");
          return (
            <li
              key={id}
              className={classes.join(" ")}
              data-response={id}
              onDragOver={(e) => {
                if (dragId === null) return;
                e.preventDefault(); // allow dropping here
                if (overId !== id) setOverId(id);
              }}
              onDrop={(e) => {
                e.preventDefault();
                drop(id);
              }}
              onAnimationEnd={() => setSettleId((current) => (current === id ? null : current))}
              style={{ opacity: dragId === id ? 0.5 : 1 }}
            >
              <div className="rr-card-head">
                <span className="rr-number">
                  Response {response.number} <kbd>{response.number}</kbd>
                </span>
                <span className="rr-rank">{ranked ? `Rank ${index + 1}` : "Not ranked"}</span>
                <span className="rr-tools">
                  <button type="button" className="rr-up" aria-label={`Move response ${response.number} up`} disabled={index === 0} onClick={() => move(id, -1)}>
                    <Icon name="up" />
                  </button>
                  <button type="button" className="rr-down" aria-label={`Move response ${response.number} down`} disabled={index === state.order.length - 1} onClick={() => move(id, 1)}>
                    <Icon name="down" />
                  </button>
                  <span
                    className="rr-handle"
                    draggable
                    aria-hidden="true"
                    title="Drag to reorder"
                    onDragStart={(e) => {
                      setDragId(id);
                      if (e.dataTransfer) {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", id); // Firefox only starts a drag with data set
                        const card = (e.currentTarget as HTMLElement).closest("li");
                        if (card && e.dataTransfer.setDragImage) e.dataTransfer.setDragImage(card, 16, 16);
                      }
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setOverId(null);
                    }}
                  >
                    <Icon name="grip" />
                  </span>
                </span>
              </div>
              <ResponseText text={response.text} number={response.number} />
            </li>
          );
        })}
      </ol>

      {state.placed > 0 ? (
        <div className="rr-actions">
          <button type="button" className="rr-reset" onClick={() => commit(initialState(ids))}>
            Start over
          </button>
        </div>
      ) : null}

      <p className="rr-hint">Drag to reorder, or use keys 1-{ids.length}. Enter submits.</p>
    </>
  );
}

/**
 * The Response Ranking task screen (FR-R1 to FR-R3): the prompt, then the
 * responses as cards that the labeler puts in order, best at the top. Reorder
 * with the arrow buttons, by dragging, or by pressing the response numbers
 * (1 to 4) in ranking order. The label is the ordered list of response ids.
 *
 * Enter (submit) and S (skip) belong to the core shell and are not handled here.
 */
export function ResponseRankingScreen({ task, onChange }: { task: Task; onChange: (value: ResponseRankingValue) => void }) {
  const payload = useMemo(() => readPayload(task.payload), [task.payload]);

  if (!payload) {
    return (
      <p className="rr-problem" role="alert">
        This task needs a prompt and 2 to 4 responses, so it cannot be ranked. Skip it.
      </p>
    );
  }

  return (
    <div className="rr-screen">
      <section className="rr-prompt" aria-label="Prompt">
        <p className="rr-label">Prompt</p>
        <div className="rr-prompt-text" style={{ whiteSpace: "pre-wrap" }}>
          {payload.prompt}
        </div>
      </section>

      <p className="rr-guide">
        <strong>Best means:</strong> {RANKING_GUIDE}
      </p>

      <Ranker key={task.id} responses={payload.responses} onChange={onChange} />

      <p className="rr-note">{AGREEMENT_NOTE}</p>
    </div>
  );
}
