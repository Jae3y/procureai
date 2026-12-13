"use client";

import { trackStep } from "@/lib/analytics/steps";
import { useEffect, useRef, useState } from "react";
import { useAction } from "./hooks";
import { HeardFromQuestion, heardFromBody } from "./heard-from";
import { fireSignUpEvent } from "./sign-up-event";
import type { HeardFrom } from "@/lib/onboarding-options";
import { Spinner } from "./ui";

type Fields = {
  businessName: string;
  phone: string;
  sells: string;
  city: string;
  rcNumber: string;
  ownerName: string;
  bankCode: string;
  accountNumber: string;
  email: string;
  consent: boolean;
  password: string;
};

const EMPTY: Fields = { businessName: "", phone: "", sells: "", city: "", rcNumber: "", ownerName: "", bankCode: "", accountNumber: "", email: "", consent: false, password: "" };

const cleanBankName = (s: string) => s.replaceAll("&amp;", "&").replaceAll("&#38;", "&").trim();

const POPULAR_BANKS: readonly RegExp[] = [
  /^gtbank\b|^guaranty trust/i,
  /^access bank/i,
  /^zenith bank/i,
  /^united bank for africa|\buba\b/i,
  /^first bank/i,
  /^opay\b/i,
  /^kuda\b/i,
  /^moniepoint\b/i,
  /^palmpay\b/i,
  /^fidelity bank/i,
  /^wema bank/i,
  /^stanbic ibtc/i,
  /^fcmb\b|^first city monument/i,
  /^sterling bank/i,
  /^ecobank/i,
  /^union bank/i,
  /^polaris bank/i,
];

function bankRank(name: string): number {
  const n = cleanBankName(name);
  const idx = POPULAR_BANKS.findIndex((re) => re.test(n));
  return idx === -1 ? POPULAR_BANKS.length : idx;
}

const SHOP_PRESETS = [
  "Provisions & groceries",
  "Fashion & clothes",
  "Perfumes & beauty",
  "Phones & accessories",
  "Automobiles & parts",
  "Smart gadgets & tech",
  "Electronics & solar",
  "Home & kitchen",
  "Printing & branding",
  "Building materials",
  "General / multi-item shop",
] as const;

function splitTags(raw: string): string[] {
  return raw
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
}

function togglePreset(raw: string, preset: string): string {
  const parts = splitTags(raw);
  const exists = parts.some((p) => p.toLowerCase() === preset.toLowerCase());
  const next = exists ? parts.filter((p) => p.toLowerCase() !== preset.toLowerCase()) : [...parts, preset];
  const joined = next.join(", ");
  return joined.length <= 400 ? joined : raw;
}

type AdvantageCard = {
  id: string;
  tag: string;
  title: string;
  body: string;
  accent?: boolean;
};

const ADVANTAGE_CARDS: readonly AdvantageCard[] = [
  {
    id: "upfront",
    tag: "Paid upfront",
    title: "Get paid before you start work.",
    body: "30% goes to your account the moment the buyer pays (10% on your first 3 orders), and the rest is held safely until delivery.",
    accent: true,
  },
  {
    id: "trust-page",
    tag: "Day-one trust page",
    title: "Turn hesitant IG & WhatsApp buyers into orders.",
    body: "Get a verified public link and QR code you can drop in your bio and chats from day one.",
  },
  {
    id: "zero-ads",
    tag: "Zero ad spend",
    title: "Buyers come straight to you.",
    body: "No boosting posts. Only hear when a real buyer wants what you sell, and reply in plain English.",
  },
  {
    id: "fair-ranking",
    tag: "Fair ranking",
    title: "Real businesses only. Never outpriced by fakes.",
    body: "Every seller is live-checked. Nobody can pay to rank above you.",
  },
  {
    id: "repeat-buyers",
    tag: "Repeat business",
    title: "Customers you win come back to you first.",
    body: "Every finished order builds your verified track record and gives you priority on reorders.",
  },
  {
    id: "founding-perk",
    tag: "Founding perk",
    title: "₦0 seller fees for your first 6 months.",
    body: "Join free now and lock in your permanent Founding Vendor badge.",
    accent: true,
  },
];

function VendorShowcase({
  businessName,
  city,
  onStart,
}: {
  businessName: string;
  city: string;
  onStart: () => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const interactingRef = useRef(false);
  const resumeTimerRef = useRef<number | null>(null);

  const pauseBriefly = () => {
    interactingRef.current = true;
    if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = window.setTimeout(() => {
      interactingRef.current = false;
    }, 1400);
  };

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      if (!interactingRef.current) {
        const half = track.scrollWidth / 2;
        if (half > 0) {
          track.scrollLeft += dt * 0.045;
          if (track.scrollLeft >= half) track.scrollLeft -= half;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
    };
  }, []);

  const handleScroll = () => {
    const track = trackRef.current;
    if (!track || !interactingRef.current) return;
    const half = track.scrollWidth / 2;
    if (half <= 0) return;
    if (track.scrollLeft >= half) track.scrollLeft -= half;
    else if (track.scrollLeft <= 1) track.scrollLeft += half - 2;
  };

  const labelPreview = businessName.trim() ? `${businessName.trim()}${city.trim() ? ` · ${city.trim()}` : ""}` : null;

  return (
    <section className="vj-deck" aria-label="Why sellers join ProcureAI">
      <div
        ref={trackRef}
        className="vj-track-endless"
        onPointerDown={pauseBriefly}
        onTouchStart={pauseBriefly}
        onTouchMove={pauseBriefly}
        onWheel={pauseBriefly}
        onScroll={handleScroll}
        onMouseEnter={() => {
          interactingRef.current = true;
        }}
        onMouseLeave={() => {
          interactingRef.current = false;
        }}
      >
        {[0, 1].map((dup) =>
          ADVANTAGE_CARDS.map((card) => (
            <article
              key={`${dup}-${card.id}`}
              className={`vj-card-item${card.accent ? " accent" : ""}`}
              aria-hidden={dup === 1 || undefined}
            >
              <span className="vj-kicker">{card.tag}</span>
              <h2 className="vj-card-title">{card.title}</h2>
              <p className="note" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.42 }}>
                {card.id === "trust-page" && labelPreview ? `${labelPreview} — ${card.body}` : card.body}
              </p>
              {card.id === "founding-perk" ? (
                <button
                  type="button"
                  className="vj-inline-cta"
                  tabIndex={dup === 1 ? -1 : undefined}
                  onClick={onStart}
                >
                  Start registering ↓
                </button>
              ) : null}
            </article>
          )),
        )}
      </div>
    </section>
  );
}

/** Custom searchable bank picker — avoids Chromium/webview native <select> double-arrow glitches and makes 250+ banks fast to pick. */
function BankPicker({
  banks,
  value,
  onChange,
  invalid,
}: {
  banks: Array<{ name: string; code: string }>;
  value: string;
  onChange: (code: string) => void;
  invalid: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const selected = banks.find((b) => b.code === value);
  const q = query.trim().toLowerCase();
  const ordered = [...banks].sort((a, b) => bankRank(a.name) - bankRank(b.name) || cleanBankName(a.name).localeCompare(cleanBankName(b.name)));
  const matches = q ? ordered.filter((b) => cleanBankName(b.name).toLowerCase().includes(q)) : ordered;
  const label = banks.length === 0 ? "Bank list unavailable" : selected ? cleanBankName(selected.name) : "Choose your bank";

  return (
    <div ref={rootRef} className="bank-picker">
      <button
        id="j-bankCode"
        type="button"
        className="input bank-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={invalid}
        disabled={banks.length === 0}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={`bank-trigger-label${selected ? "" : " placeholder"}`}>{label}</span>
        <svg className={`bank-chevron${open ? " open" : ""}`} width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open ? (
        <div className="bank-menu">
          <input
            ref={searchRef}
            type="search"
            className="input bank-search"
            aria-label="Search bank"
            placeholder="Search bank (e.g. GTBank, OPay, Access, Kuda)…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <ul role="listbox" aria-label="Banks" className="bank-list">
            {matches.length === 0 ? (
              <li className="note" style={{ padding: "10px 12px", fontSize: 14, margin: 0 }}>
                No bank matches that search.
              </li>
            ) : (
              matches.map((b) => {
                const on = b.code === value;
                return (
                  <li key={b.code} role="option" aria-selected={on}>
                    <button
                      type="button"
                      className={`bank-opt${on ? " on" : ""}`}
                      onClick={() => {
                        onChange(b.code);
                        setQuery("");
                        setOpen(false);
                      }}
                    >
                      {cleanBankName(b.name)}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

type BankStatus =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "verified"; accountName: string }
  | { state: "invalid"; message: string }
  | { state: "note"; message: string };

/** Vendor registration: once, on a phone, or adding another business arm under the same account. */
export function VendorJoin({
  banks,
  banksError,
  signedInEmail,
  foundingSpotsLeft = 0,
  addingAnother = false,
}: {
  banks: Array<{ name: string; code: string }>;
  banksError: string | null;
  signedInEmail: string | null;
  foundingSpotsLeft?: number;
  addingAnother?: boolean;
}) {
  const [f, setF] = useState<Fields>({ ...EMPTY, email: signedInEmail ?? "" });
  const [heard, setHeard] = useState<HeardFrom | "">("");
  const [heardDetail, setHeardDetail] = useState("");
  const send = useAction<Partial<Fields> & { heardFrom?: string; heardFromDetail?: string }, { id: string; businessName: string; foundingNumber: number | null }>("/api/vendors/register");
  const [founding, setFounding] = useState<number | null>(null);
  const [done, setDone] = useState<{ id: string; name: string } | null>(null);
  const [showPw, setShowPw] = useState(false);
  const [bankStatus, setBankStatus] = useState<BankStatus>({ state: "idle" });
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [back, setBack] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const bankCode = f.bankCode.trim();
    const accountNumber = f.accountNumber.trim();
    if (!bankCode || !/^\d{10}$/.test(accountNumber)) {
      setBankStatus({ state: "idle" });
      return;
    }
    const ac = new AbortController();
    setBankStatus({ state: "checking" });
    void fetch("/api/vendors/resolve-bank", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ bankCode, accountNumber }),
      signal: ac.signal,
    })
      .then(async (res) => {
        const data = (await res.json()) as {
          status?: "verified" | "invalid" | "skipped" | "unavailable";
          accountName?: string | null;
          message?: string;
          error?: { message?: string };
        };
        if (ac.signal.aborted) return;
        if (!res.ok) {
          setBankStatus({ state: "note", message: data.error?.message || "We'll confirm your account before payout." });
          return;
        }
        if (data.status === "verified" && data.accountName) {
          const verifiedName = data.accountName;
          setBankStatus({ state: "verified", accountName: verifiedName });
          setF((s) => (s.ownerName.trim() ? s : { ...s, ownerName: verifiedName }));
        } else if (data.status === "invalid") {
          setBankStatus({ state: "invalid", message: data.message ?? "Could not resolve that account number." });
        } else {
          setBankStatus({ state: "idle" });
        }
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        setBankStatus({ state: "note", message: "We'll confirm your account before your first payout." });
      });
    return () => ac.abort();
  }, [f.bankCode, f.accountNumber]);
  const issues = ((send.error?.details as { issues?: Array<{ path: string; message: string }> } | undefined)?.issues ?? []).reduce<Record<string, string>>(
    (acc, i) => ({ ...acc, [i.path]: i.message }),
    {},
  );
  const activeTags = new Set(splitTags(f.sells).map((t) => t.toLowerCase()));
  const hasRc = f.rcNumber.trim().length > 0;
  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF((s) => ({ ...s, [k]: k === "consent" ? (e.target as HTMLInputElement).checked : e.target.value }));
  const field = (k: keyof Fields, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="field">
      <label htmlFor={`j-${k}`}>{label}</label>
      <input id={`j-${k}`} className="input" value={String(f[k])} onChange={set(k)} aria-invalid={Boolean(issues[k])} {...props} />
      {issues[k] ? <span className="form-error" style={{ marginTop: 0 }}>{issues[k]}</span> : null}
    </div>
  );

  // One short screen at a time. Payout details are optional: skipped, they are asked for again with the first quote.
  const digits = f.phone.replace(/\D/g, "");
  const anyPayout = Boolean(f.bankCode.trim() || f.accountNumber.trim() || f.ownerName.trim());
  const payoutBad = anyPayout && (!f.bankCode.trim() || !/^\d{10}$/.test(f.accountNumber.trim()) || (!hasRc && f.ownerName.trim().split(/\s+/).filter(Boolean).length < 2));
  const needs: string[][] = [
    [f.businessName.trim().length < 2 ? "your business name" : "", f.sells.trim().length < 3 ? "what you sell" : "", f.city.trim().length < 2 ? "your city" : ""],
    [
      digits.length < 10 ? "your phone number" : "",
      !/^\S+@\S+\.\S+$/.test(f.email.trim()) ? "a business email" : "",
      !signedInEmail && f.password.length < 10 ? "a password of at least 10 characters" : "",
    ],
    [payoutBad ? "the bank, a 10-digit account number and the name on the account (or clear them to skip)" : "", bankStatus.state === "invalid" ? "a correct account number" : "", !f.consent ? "agreeing to the terms" : ""],
  ];
  const missing = (needs[step] ?? []).filter(Boolean);
  const ready = missing.length === 0;
  const started = step === 0 ? Boolean(f.businessName || f.sells || f.city) : step === 1 ? Boolean(f.phone || f.password) : anyPayout || f.consent;

  // A refusal that belongs to an earlier screen takes the person back to it.
  const stepOfPath = (path: string): 0 | 1 | 2 => (["businessName", "sells", "city"].includes(path) ? 0 : ["phone", "email", "password"].includes(path) ? 1 : 2);
  const errorStep = Object.keys(issues).length ? Math.min(...Object.keys(issues).map(stepOfPath)) : null;
  useEffect(() => {
    if (errorStep !== null && errorStep < step) {
      setBack(true);
      setStep(errorStep as 0 | 1);
    }
  }, [errorStep, step, send.error]);
  const didMount = useRef(false);
  useEffect(() => {
    trackStep("seller_step", { step });
  }, [step]);
  useEffect(() => {
    if (!didMount.current) {
      didMount.current = true;
      return;
    }
    heading.current?.focus();
  }, [step]);
  const go = (to: 0 | 1 | 2) => {
    setBack(to < step);
    setStep(to);
  };
  const submit = () => {
    const { password, ...profile } = f;
    setSkipped(!(f.bankCode.trim() && f.accountNumber.trim()));
    void send.run(signedInEmail ? profile : { ...profile, password, ...heardFromBody(heard, heardDetail) }).then((r) => {
      if (r.ok) {
        setFounding(r.data.foundingNumber);
        setDone({ id: r.data.id, name: r.data.businessName });
        // Stays on this page, so the layout's listener wouldn't see the new account until the next one. Signed out with a
        // password, this request opened an account, so the event goes even if a replayed reply carried no cookie.
        trackStep("seller_registered", { payout_given: Boolean(f.bankCode.trim() && f.accountNumber.trim()), cac_given: Boolean(f.rcNumber.trim()) });
        fireSignUpEvent(!signedInEmail && password ? "email" : undefined);
      }
    });
  };

  return (
    <main id="main" className="phone">
      <div className="phone-logo">
        <span className="logo-mark" aria-hidden="true" style={{ display: "flex", alignItems: "center" }}>
          <span className="d" />
          <span className="b" />
          <span className="r" />
        </span>
        <span className="logo-word">ProcureAI</span>
      </div>
      {done ? (
        <div style={{ paddingTop: 36 }} role="status">
          <h1>You&apos;re registered.</h1>
          <p className="note">
            {done.name} is now in ProcureAI&apos;s vendor directory. When a buyer asks for what you sell, you get a link: just write your price and terms, the way you would on
            WhatsApp.
          </p>
          {skipped ? (
            <p className="note" style={{ fontSize: 14 }}>
              <strong>One more thing to be chosen:</strong> add your payout account from your dashboard. Until then, ProcureAI asks for it with each quote, and a buyer can only choose you once it has been checked.
            </p>
          ) : null}
          <p className="note" style={{ fontSize: 14 }}>
            ProcureAI checks your business and bank account each time a buyer considers your quote. You&apos;re paid 30% as soon as the buyer&apos;s payment is confirmed, and the rest when delivery is confirmed. Your first 3 orders start with 10% while you build a track record.
          </p>
          {founding ? (
            <p className="note" style={{ fontSize: 14 }}>
              <span className="founding-badge">Founding vendor #{founding}</span>
              <br />
              <br />
              You&apos;re one of the first 100 businesses on ProcureAI: this badge stays on your profile for good, and you pay 0% seller fees for your first 6 months once fees start.
            </p>
          ) : null}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 16 }}>
            <a className="btn" href="/vendor">
              Open dashboard &amp; QR code
            </a>
            <a className="btn-2" href={`/sellers/${done.id}`}>
              View your public page
            </a>
          </div>
        </div>
      ) : (
        <form
          noValidate
          style={{ paddingTop: 36, display: "grid", gap: 14 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!ready) return;
            if (step < 2) go((step + 1) as 1 | 2);
            else submit();
          }}
        >
          <div className="label">{addingAnother ? "New business arm" : "For vendors"}</div>
          <h1>{addingAnother ? "Add another business under your account." : "Register once. Get paid before you start."}</h1>
          <p className="note" style={{ margin: "2px 0 0" }}>
            {addingAnother
              ? "Each arm gets its own products and public trust page, while sharing your single login."
              : "Free to join. Verified buyers, staged payouts, and your own trust page from day one."}
          </p>
          {!addingAnother && foundingSpotsLeft > 0 ? (
            <div className="callout-codes" role="note" style={{ padding: "12px 14px" }}>
              <span className="founding-badge">Founding vendor · {foundingSpotsLeft} of 100 spots left</span>
              <p className="note" style={{ margin: "8px 0 0", fontSize: 13 }}>
                Permanent badge · <strong>0% seller fees for your first 6 months</strong> once fees start.
              </p>
            </div>
          ) : null}
          {addingAnother || step > 0 ? null : (
            <VendorShowcase
              businessName={f.businessName}
              city={f.city}
              onStart={() => {
                const el = document.getElementById("j-businessName");
                el?.scrollIntoView({ behavior: "smooth", block: "center" });
                el?.focus({ preventScroll: true });
              }}
            />
          )}
          <p className="flow-count" aria-live="polite" style={{ margin: "6px 0 0" }}>
            Step {step + 1} of 3
          </p>
          <div className="flow-bars" aria-hidden="true" style={{ margin: 0 }}>
            {[0, 1, 2].map((i) => (
              <span key={i} className={i <= step ? "on" : ""} />
            ))}
          </div>
          <div key={step} className={`flow-step ${back ? "from-left" : "from-right"}`}>
            <h2 className="flow-sub" tabIndex={-1} ref={heading}>
              {["Your business", "How buyers reach you", "Get paid (optional for now)"][step]}
            </h2>

            {step === 0 ? (
              <>
                {field("businessName", "Business name", { autoComplete: "organization" })}
                <div className="field">
                  <label htmlFor="j-sells">What you sell</label>
                  <input
                    id="j-sells"
                    className="input"
                    value={f.sells}
                    onChange={set("sells")}
                    aria-invalid={Boolean(issues.sells)}
                    maxLength={400}
                    placeholder="e.g. Provisions & groceries, perfumes, sneakers, Indomie"
                  />
                  {issues.sells ? <span className="form-error" style={{ marginTop: 0 }}>{issues.sells}</span> : null}
                  <p className="note" style={{ margin: "2px 0 0", fontSize: 13 }}>
                    Focused shop or multi-item provisions store? Tap all that fit, then add specific brands or items.
                  </p>
                  <div className="vj-pills" role="group" aria-label="Shop type quick tags">
                    {SHOP_PRESETS.map((preset) => {
                      const on = activeTags.has(preset.toLowerCase());
                      return (
                        <button key={preset} type="button" aria-pressed={on} className={`vj-pill${on ? " on" : ""}`} onClick={() => setF((s) => ({ ...s, sells: togglePreset(s.sells, preset) }))}>
                          {on ? `✓ ${preset}` : `+ ${preset}`}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {field("city", "City", { autoComplete: "address-level2", placeholder: "Owerri" })}
              </>
            ) : null}

            {step === 1 ? (
              <>
                {field("phone", "Phone (where buyers' requests reach you)", { type: "tel", inputMode: "tel", autoComplete: "tel", placeholder: "0803 412 7781" })}
                {addingAnother ? (
                  <p className="note" style={{ margin: "-6px 0 0", fontSize: 13 }}>
                    Use the direct WhatsApp/phone number for this business arm.
                  </p>
                ) : null}
                {field("email", "Business email", { type: "email", inputMode: "email", autoComplete: "email" })}
                {signedInEmail ? (
                  <p className="note" style={{ margin: 0, fontSize: 14 }}>
                    {addingAnother
                      ? `This business joins your account (${signedInEmail}). You can switch between your businesses anytime from your dashboard.`
                      : `This profile joins your account (${signedInEmail}).`}
                  </p>
                ) : (
                  <>
                    <div className="field">
                      <label htmlFor="j-password">Choose a password (at least 10 characters)</label>
                      <div className="pw-wrap">
                        <input id="j-password" className="input" type={showPw ? "text" : "password"} autoComplete="new-password" value={f.password} onChange={set("password")} aria-invalid={Boolean(issues.password)} />
                        <button type="button" className="pw-toggle" onClick={() => setShowPw((x) => !x)} aria-label={showPw ? "Hide password" : "Show password"} aria-pressed={showPw}>
                          {showPw ? "Hide" : "Show"}
                        </button>
                      </div>
                      {issues.password ? <span className="form-error" style={{ marginTop: 0 }}>{issues.password}</span> : null}
                    </div>
                    <p className="note" style={{ margin: 0, fontSize: 14 }}>
                      Avoid your business name or email. You&apos;ll sign in with your business email and this password to see requests and change your details. Already have an account?{" "}
                      <a href="/login?next=/vendors/join">Sign in first</a>.
                    </p>
                  </>
                )}
              </>
            ) : null}

            {step === 2 ? (
              <>
                <p className="note" style={{ margin: 0 }}>
                  You can skip this and finish in a minute. ProcureAI asks for your payout account with your first quote, and you can add it any time from your dashboard. A buyer can only choose you once it has been checked.
                </p>
                {field("rcNumber", "CAC registration number (RC or BN, optional)", { placeholder: "RC1482093 or BN9976366", autoCapitalize: "characters" })}
                <p className="note" style={{ margin: "-4px 0 0", fontSize: 13.5 }}>
                  {hasRc ? (
                    <span style={{ color: "var(--green)", fontWeight: 500 }}>✓ Verified registered business: unlocks unlimited order sizes, priority placement, and higher buyer trust.</span>
                  ) : (
                    "No CAC yet? You can still start selling today and get paid straight to your bank. Adding an RC or BN anytime unlocks unlimited order sizes and priority with bigger buyers."
                  )}
                </p>
                <div className="field">
                  <label htmlFor="j-bankCode">Bank</label>
                  <BankPicker banks={banks} value={f.bankCode} onChange={(bankCode) => setF((s) => ({ ...s, bankCode }))} invalid={Boolean(issues.bankCode)} />
                  {banksError ? <span className="form-error">{banksError}</span> : null}
                  {issues.bankCode ? <span className="form-error">{issues.bankCode}</span> : null}
                </div>
                {field("accountNumber", "Business account number", { inputMode: "numeric", pattern: "[0-9]*", maxLength: 10, autoComplete: "off" })}
                <div aria-live="polite" style={{ marginTop: -6 }}>
                  {bankStatus.state === "checking" ? (
                    <p className="note" style={{ margin: 0, fontSize: 13 }}>Checking account with your bank…</p>
                  ) : bankStatus.state === "verified" ? (
                    <p className="note" style={{ margin: 0, fontSize: 13, color: "var(--green)", fontWeight: 600 }}>✓ Account confirmed: {bankStatus.accountName}</p>
                  ) : bankStatus.state === "invalid" ? (
                    <p className="form-error" style={{ margin: 0 }}>{bankStatus.message}</p>
                  ) : bankStatus.state === "note" ? (
                    <p className="note" style={{ margin: 0, fontSize: 13 }}>{bankStatus.message}</p>
                  ) : null}
                </div>
                {field("ownerName", hasRc ? "Full name on your bank account (optional)" : "Full name on your bank account", { autoComplete: "name", placeholder: "e.g. Ngozi Okafor" })}
                {signedInEmail ? null : <HeardFromQuestion id="join-heard" value={heard} detail={heardDetail} onChange={(v, d) => { setHeard(v); setHeardDetail(d); }} />}
                <label className="check">
                  <input type="checkbox" checked={f.consent} onChange={set("consent")} />
                  <span>
                    I agree to the <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>, and that ProcureAI can check this business and bank account whenever a buyer considers my quote.
                  </span>
                </label>
                {issues.consent ? <span className="form-error">{issues.consent}</span> : null}
              </>
            ) : null}
          </div>

          <div className="flow-actions">
            {step > 0 ? (
              <button type="button" className="btn-text" disabled={send.pending} onClick={() => go((step - 1) as 0 | 1)}>
                Back
              </button>
            ) : (
              <span />
            )}
            <button type="submit" className="btn" disabled={send.pending || !ready} aria-describedby="join-missing">
              {send.pending ? <Spinner label={addingAnother ? "Adding business" : "Registering"} /> : step < 2 ? "Continue" : addingAnother ? "Add business arm" : "Register my business"}
            </button>
          </div>
          {step === 2 && !anyPayout ? (
            <p className="note" style={{ margin: 0, fontSize: 14 }}>
              Nothing to add yet? Just tick the box and register: you can add your payout account later.
            </p>
          ) : null}
          <p id="join-missing" className="note" style={{ fontSize: 14, margin: 0 }} aria-live="polite">
            {started && !ready ? `Still needed: ${missing.join(", ")}.` : ""}
          </p>
          <div aria-live="polite">{send.error && !Object.keys(issues).length ? <p className="form-error">{send.error.message}</p> : null}</div>
        </form>
      )}
    </main>
  );
}
