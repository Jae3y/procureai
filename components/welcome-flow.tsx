"use client";

import { trackStep } from "@/lib/analytics/steps";
import { useEffect, useRef, useState } from "react";
import { useAction } from "./hooks";
import { Spinner } from "./ui";
import { HEARD, INTENTS, type HeardFrom, type Intent } from "@/lib/onboarding-options";

/**
 * Two taps, one question per screen: what brings you here, then (optionally) how you found us. A seller is taken on to
 * the seller page, which already knows who they are; everyone else carries on where they were going.
 */
export function WelcomeFlow({ firstName, next, heardKnown }: { firstName: string; next: string; heardKnown: boolean }) {
  const [step, setStep] = useState<0 | 1>(0);
  const [back, setBack] = useState(false);
  const [intent, setIntent] = useState<Intent | "">("");
  const [heard, setHeard] = useState<HeardFrom | "">("");
  const save = useAction<{ intent: Intent; heardFrom?: HeardFrom }, { ok: boolean; intent: Intent }>("/api/account/onboarding");
  const heading = useRef<HTMLHeadingElement>(null);

  // Moving to a new screen puts the reader at its question.
  useEffect(() => {
    trackStep("welcome_step", { step });
  }, [step]);
  useEffect(() => {
    heading.current?.focus();
  }, [step]);

  const finish = (chosen: Intent, heardFrom: HeardFrom | "") => {
    void save.run({ intent: chosen, ...(heardFrom ? { heardFrom } : {}) }).then((r) => {
      if (r.ok) trackStep("welcome_done", { intent: chosen });
      if (r.ok) window.location.assign(chosen === "SELL" || chosen === "BOTH" ? "/vendors/join" : next);
    });
  };

  const toHeard = () => {
    if (!intent) return;
    if (heardKnown) finish(intent, "");
    else {
      setBack(false);
      setStep(1);
    }
  };

  return (
    <section className="flow" aria-labelledby="flow-title">
      <p className="flow-count" aria-live="polite">
        {heardKnown ? "One quick question" : `Step ${step + 1} of 2`}
      </p>
      <div className="flow-bars" aria-hidden="true">
        <span className="on" />
        {heardKnown ? null : <span className={step === 1 ? "on" : ""} />}
      </div>

      <div key={step} className={`flow-step ${back ? "from-left" : "from-right"}`}>
        {step === 0 ? (
          <>
            <h1 id="flow-title" className="flow-title" tabIndex={-1} ref={heading}>
              {firstName ? `Welcome, ${firstName}.` : "Welcome."} What brings you here?
            </h1>
            <fieldset className="intent-set">
              <legend className="sr-only">What brings you to ProcureAI</legend>
              <div className="intent-grid">
                {INTENTS.map((o) => (
                  <label key={o.value} className={`intent-card${intent === o.value ? " on" : ""}`}>
                    <input type="radio" name="intent" value={o.value} checked={intent === o.value} onChange={() => setIntent(o.value)} />
                    <span className="intent-title">{o.title}</span>
                    <span className="intent-hint">{o.hint}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flow-actions">
              <button type="button" className="btn" disabled={!intent || save.pending} onClick={toHeard}>
                {save.pending ? <Spinner label="Saving" /> : heardKnown ? "Let's go" : "Continue"}
              </button>
            </div>
          </>
        ) : (
          <>
            <h1 id="flow-title" className="flow-title" tabIndex={-1} ref={heading}>
              How did you hear about us?
            </h1>
            <p className="note">Optional. It helps us see what's working.</p>
            <div className="chip-row" role="group" aria-label="How you heard about ProcureAI">
              {HEARD.map((h) => (
                <button key={h.value} type="button" className={`chip${heard === h.value ? " on" : ""}`} aria-pressed={heard === h.value} onClick={() => setHeard(heard === h.value ? "" : h.value)}>
                  {h.label}
                </button>
              ))}
            </div>
            <div className="flow-actions">
              <button
                type="button"
                className="btn-text"
                disabled={save.pending}
                onClick={() => {
                  setBack(true);
                  setStep(0);
                }}
              >
                Back
              </button>
              <button type="button" className="btn" disabled={!intent || save.pending} onClick={() => intent && finish(intent, heard)}>
                {save.pending ? <Spinner label="Saving" /> : heard ? "Finish" : "Skip and finish"}
              </button>
            </div>
          </>
        )}
      </div>
      <div aria-live="polite">{save.error ? <p className="form-error">{save.error.message}</p> : null}</div>
    </section>
  );
}
