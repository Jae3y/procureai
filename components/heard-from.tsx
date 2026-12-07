"use client";

import { HEARD_DETAIL_MAX } from "@/lib/attribution";
import { HEARD, type HeardFrom } from "@/lib/onboarding-options";

/**
 * "How did you hear about us? (optional)": one tap to pick, tap again to clear, and a short note box only for "Other".
 * Shared by the buyer sign-up, the welcome step after Google sign-in and the seller registration. It never blocks anything.
 */
export function HeardFromQuestion({
  id,
  value,
  detail,
  onChange,
  title = "How did you hear about ProcureAI? (optional)",
}: {
  id: string;
  value: HeardFrom | "";
  detail: string;
  onChange: (value: HeardFrom | "", detail: string) => void;
  title?: string;
}) {
  return (
    <div>
      <p className="flow-q" id={`${id}-q`}>
        {title}
      </p>
      <div className="chip-row" role="group" aria-labelledby={`${id}-q`}>
        {HEARD.map((h) => (
          <button
            key={h.value}
            type="button"
            className={`chip${value === h.value ? " on" : ""}`}
            aria-pressed={value === h.value}
            onClick={() => onChange(value === h.value ? "" : h.value, value === h.value ? "" : detail)}
          >
            {h.label}
          </button>
        ))}
      </div>
      {value === "OTHER" ? (
        <div className="field" style={{ marginTop: 12 }}>
          <label htmlFor={`${id}-detail`}>Where? (optional)</label>
          <input id={`${id}-detail`} className="input" maxLength={HEARD_DETAIL_MAX} autoComplete="off" value={detail} onChange={(e) => onChange("OTHER", e.target.value)} />
        </div>
      ) : null}
    </div>
  );
}

/** The two fields to send with a form, left out entirely when nothing was picked. */
export function heardFromBody(value: HeardFrom | "", detail: string): { heardFrom?: HeardFrom; heardFromDetail?: string } {
  if (!value) return {};
  const note = detail.trim();
  return { heardFrom: value, ...(value === "OTHER" && note ? { heardFromDetail: note } : {}) };
}
