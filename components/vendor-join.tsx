"use client";

import { useEffect, useRef, useState } from "react";
import { useAction } from "./hooks";
import { fireSignUpEvent } from "./sign-up-event";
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

const cleanBankName = (s: string) => s.replaceAll("&amp;", "&").replaceAll("&#38;", "&");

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

const STORY_DURATION_MS = 4500;

function VendorShowcase({
  businessName,
  city,
  sells,
  onStart,
}: {
  businessName: string;
  city: string;
  sells: string;
  onStart: () => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [lockedPause, setLockedPause] = useState(false);
  const [hovered, setHovered] = useState(false);
  const paused = lockedPause || hovered;

  const previewName = businessName.trim() || "Your Business Name";
  const previewMeta = [city.trim() || "Lagos", sells.trim() || "Provisions & groceries, perfumes"].join(" · ");

  const scrollToSlide = (idx: number) => {
    const track = trackRef.current;
    const card = track?.children[idx] as HTMLElement | undefined;
    if (track && card) track.scrollTo({ left: card.offsetLeft, behavior: "smooth" });
  };

  useEffect(() => {
    if (paused) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      setActive((prev) => {
        const next = (prev + 1) % 4;
        scrollToSlide(next);
        return next;
      });
    }, STORY_DURATION_MS);
    return () => window.clearInterval(id);
  }, [paused]);

  const handleScroll = () => {
    const track = trackRef.current;
    if (!track) return;
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < track.children.length; i++) {
      const card = track.children[i] as HTMLElement;
      const dist = Math.abs(card.offsetLeft - track.scrollLeft);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    if (best !== active) setActive(best);
  };

  const manualSelect = (idx: number) => {
    const clamped = Math.max(0, Math.min(3, idx));
    setLockedPause(true);
    setActive(clamped);
    scrollToSlide(clamped);
  };

  return (
    <section
      className={`vj-deck${paused ? " paused" : ""}`}
      aria-roledescription="carousel"
      aria-label="Why sellers join ProcureAI"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onTouchStart={() => setLockedPause(true)}
      onPointerDown={(e) => {
        if (e.pointerType !== "mouse") setLockedPause(true);
      }}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          manualSelect(active + 1);
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          manualSelect(active - 1);
        }
      }}
    >
      <div className="vj-bars" role="tablist" aria-label="Slide progress">
        {[0, 1, 2, 3].map((i) => (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={active === i}
            aria-label={`Slide ${i + 1} of 4`}
            className={`vj-bar${i < active ? " done" : ""}`}
            onClick={() => manualSelect(i)}
          >
            {i === active ? <span key={active} className="vj-bar-fill" /> : null}
          </button>
        ))}
      </div>

      <div ref={trackRef} className="vj-track" onScroll={handleScroll} tabIndex={0}>
        <article className="vj-slide" aria-label="01 Get paid first">
          <span className="vj-eyebrow">01 · Get paid first</span>
          <h2 className="vj-slide-title">Get paid before you start work.</h2>
          <div className="vj-split-bar" aria-hidden="true">
            <span className="vj-split-up" />
            <span className="vj-split-hold" />
          </div>
          <p className="note" style={{ margin: 0, fontSize: 14 }}>
            <strong style={{ color: "var(--green)" }}>30% paid upfront</strong> when the buyer pays ·{" "}
            <strong style={{ color: "var(--ink)" }}>70% held</strong> until delivery. (10% upfront on your first 3 orders.)
          </p>
        </article>

        <article className="vj-slide" aria-label="02 Day-1 trust page">
          <span className="vj-eyebrow">02 · Day-1 trust page</span>
          <h2 className="vj-slide-title">Close hesitant WhatsApp &amp; IG buyers.</h2>
          <div className="vj-preview">
            <div style={{ display: "flex", gap: 10, justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "grid", gap: 3, minWidth: 0 }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  <span className="founding-badge">Founding vendor</span>
                  <span className="note" style={{ fontSize: 12, margin: 0, color: "var(--green)", fontWeight: 600 }}>✓ Verified</span>
                </div>
                <strong style={{ fontSize: 15, overflowWrap: "anywhere" }}>{previewName}</strong>
                <span className="note" style={{ fontSize: 12, margin: 0, overflowWrap: "anywhere" }}>{previewMeta}</span>
              </div>
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0, color: "var(--ink)" }}>
                <rect x="3" y="3" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.7" />
                <rect x="14" y="3" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.7" />
                <rect x="3" y="14" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.7" />
                <path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h3v1h-3zM19 14h2v2h-2z" fill="currentColor" />
              </svg>
            </div>
          </div>
          <p className="note" style={{ margin: 0, fontSize: 13 }}>
            Shareable link &amp; QR code ready the moment you register.
          </p>
        </article>

        <article className="vj-slide" aria-label="03 Free buyer leads">
          <span className="vj-eyebrow">03 · Free buyer leads</span>
          <h2 className="vj-slide-title">Zero ad spend. Buyers come to you.</h2>
          <p className="note" style={{ margin: 0, fontSize: 14 }}>
            Buyers ask for what you sell — reply in plain English on one link, no store setup needed. Works for single-niche shops, provisions stores, and multi-arm brands.
          </p>
        </article>

        <article className="vj-slide" aria-label="04 Fair ranking">
          <span className="vj-eyebrow">04 · Fair ranking</span>
          <h2 className="vj-slide-title">Real businesses only. ₦0 fee for 6 months.</h2>
          <p className="note" style={{ margin: 0, fontSize: 14 }}>
            Every seller is live-checked. Repeat buyers ask you first, and proven sellers win up to 5% above the cheapest quote.
          </p>
          <div className="vj-cta-row">
            <span className="note" style={{ margin: 0, fontSize: 13 }}>
              Register free below.
            </span>
            <button type="button" className="vj-jump-btn" onClick={onStart}>
              Start registering ↓
            </button>
          </div>
        </article>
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
  const matches = q ? banks.filter((b) => cleanBankName(b.name).toLowerCase().includes(q)) : banks;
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
  const send = useAction<Partial<Fields>, { id: string; businessName: string; foundingNumber: number | null }>("/api/vendors/register");
  const [founding, setFounding] = useState<number | null>(null);
  const [done, setDone] = useState<{ id: string; name: string } | null>(null);
  const [showPw, setShowPw] = useState(false);
  const [bankStatus, setBankStatus] = useState<BankStatus>({ state: "idle" });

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
          setBankStatus({ state: "note", message: data.message ?? "We'll confirm your account before your first payout." });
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
            const { password, ...profile } = f;
            void send.run(signedInEmail ? profile : { ...profile, password }).then((r) => {
              if (r.ok) {
                setFounding(r.data.foundingNumber);
                setDone({ id: r.data.id, name: r.data.businessName });
                // Stays on this page, so the layout's listener wouldn't see the new account until the next one. Signed out with a
                // password, this request opened an account, so the event goes even if a replayed reply carried no cookie.
                fireSignUpEvent(!signedInEmail && password ? "email" : undefined);
              }
            });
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
          {addingAnother ? null : (
            <VendorShowcase
              businessName={f.businessName}
              city={f.city}
              sells={f.sells}
              onStart={() => {
                const el = document.getElementById("j-businessName");
                el?.scrollIntoView({ behavior: "smooth", block: "center" });
                el?.focus({ preventScroll: true });
              }}
            />
          )}
          {field("businessName", "Business name", { autoComplete: "organization" })}
          {field("phone", "Phone (where buyers' requests reach you)", { type: "tel", inputMode: "tel", autoComplete: "tel", placeholder: "0803 412 7781" })}
          {addingAnother ? (
            <p className="note" style={{ margin: "-6px 0 0", fontSize: 13 }}>
              Use the direct WhatsApp/phone number for this business arm.
            </p>
          ) : null}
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
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={on}
                    className={`vj-pill${on ? " on" : ""}`}
                    onClick={() => setF((s) => ({ ...s, sells: togglePreset(s.sells, preset) }))}
                  >
                    {on ? `✓ ${preset}` : `+ ${preset}`}
                  </button>
                );
              })}
            </div>
          </div>
          {field("city", "City", { autoComplete: "address-level2", placeholder: "Owerri" })}
          {field("rcNumber", "CAC registration number (RC or BN, optional)", { placeholder: "RC1482093 or BN9976366", autoCapitalize: "characters" })}
          {field("ownerName", hasRc ? "Full name on your bank account (optional)" : "Full name on your bank account", { autoComplete: "name", placeholder: "e.g. Ngozi Okafor" })}
          <div className="vj-trust" aria-label="How verification works">
            <div className="vj-trust-head">
              <strong>How verification works</strong>
              <span className="note" style={{ margin: 0, fontSize: 12 }}>Checked live before any buyer pays</span>
            </div>
            <ul className="vj-trust-list">
              <li className={hasRc ? "" : "active"}>
                <span className="vj-step-n">1</span>
                <div>
                  <strong>Bank verified (no CAC)</strong>
                  <span>Confirmed live with your bank against your name · orders up to ₦500,000.</span>
                </div>
              </li>
              <li className={hasRc ? "active" : ""}>
                <span className="vj-step-n">2</span>
                <div>
                  <strong>CAC verified (RC, BN, LP, LLP)</strong>
                  <span>Checked live with CAC (Active company, director, proprietor, partner, or shareholder match) · full limits &amp; shown first.</span>
                </div>
              </li>
              <li>
                <span className="vj-step-n">3</span>
                <div>
                  <strong>Proven seller (3+ completed orders)</strong>
                  <span>Unlocks 30% upfront payout (up from 10%) and a 5% reliability ranking edge.</span>
                </div>
              </li>
            </ul>
          </div>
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
              <p className="note" style={{ margin: 0, fontSize: 13, color: "var(--green)", fontWeight: 600 }}>
                ✓ Account confirmed: {bankStatus.accountName}
              </p>
            ) : bankStatus.state === "invalid" ? (
              <p className="form-error" style={{ margin: 0 }}>{bankStatus.message}</p>
            ) : bankStatus.state === "note" ? (
              <p className="note" style={{ margin: 0, fontSize: 13 }}>{bankStatus.message}</p>
            ) : null}
          </div>
          {field("email", "Business email", { type: "email", inputMode: "email", autoComplete: "email" })}
          {signedInEmail ? (
            <p className="note" style={{ margin: 0, fontSize: 14 }}>
              {addingAnother
                ? `This business joins your account (${signedInEmail}) — you can switch between your businesses anytime from your dashboard.`
                : `This profile joins your account (${signedInEmail}).`}
            </p>
          ) : (
            <>
              <div className="field">
                <label htmlFor="j-password">Choose a password (at least 10 characters)</label>
                <div className="pw-wrap">
                  <input id="j-password" className="input" type={showPw ? "text" : "password"} autoComplete="new-password" value={f.password} onChange={set("password")} aria-invalid={Boolean(issues.password)} />
                  <button type="button" className="pw-toggle" onClick={() => setShowPw((s) => !s)} aria-label={showPw ? "Hide password" : "Show password"} aria-pressed={showPw}>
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
          <label className="check">
            <input type="checkbox" checked={f.consent} onChange={set("consent")} />
            <span>
              I agree that ProcureAI can check this business and bank account whenever a buyer considers my quote, and to the <a href="/terms">terms</a> and{" "}
              <a href="/privacy">privacy policy</a>.
            </span>
          </label>
          {issues.consent ? <span className="form-error">{issues.consent}</span> : null}
          <button type="submit" className="btn" style={{ marginTop: 8 }} disabled={send.pending || bankStatus.state === "invalid"}>
            {send.pending ? <Spinner label={addingAnother ? "Adding business" : "Registering"} /> : addingAnother ? "Add business arm" : "Register my business"}
          </button>
          <div aria-live="polite">{send.error && !Object.keys(issues).length ? <p className="form-error">{send.error.message}</p> : null}</div>
        </form>
      )}
    </main>
  );
}
