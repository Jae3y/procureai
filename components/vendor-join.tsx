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

const SHOWCASE_AMOUNTS = [
  { label: "₦150k", naira: 150_000 },
  { label: "₦500k", naira: 500_000 },
  { label: "₦1.5m", naira: 1_500_000 },
] as const;

const fmtNaira = (n: number) => `₦${n.toLocaleString("en-NG")}`;
const cleanBankName = (s: string) => s.replaceAll("&amp;", "&").replaceAll("&#38;", "&");

const SHOP_PRESETS = [
  "Provisions & groceries",
  "Fashion & clothes",
  "Perfumes & beauty",
  "Phones & accessories",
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

function VendorShowcase({ businessName, city, sells }: { businessName: string; city: string; sells: string }) {
  const [tab, setTab] = useState<"payout" | "store" | "trust" | "leads">("payout");
  const [amount, setAmount] = useState<number>(500_000);
  const [sharePct, setSharePct] = useState<10 | 30>(30);

  const upfront = Math.trunc((amount * sharePct) / 100);
  const balance = amount - upfront;
  const previewName = businessName.trim() || "Your Business Name";
  const previewMeta = [city.trim() || "Lagos", sells.trim() || "T-shirts, printing"].join(" · ");

  return (
    <div className="vj-showcase" aria-label="Why sellers choose ProcureAI">
      <div className="vj-tabs" role="tablist" aria-label="Seller benefits">
        {(
          [
            ["payout", "Get paid first"],
            ["store", "Day-1 trust page"],
            ["trust", "Win on trust"],
            ["leads", "Free buyer leads"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`vj-tab${tab === id ? " on" : ""}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "payout" ? (
        <div className="vj-card" role="tabpanel">
          <div className="vj-pills">
            {SHOWCASE_AMOUNTS.map((a) => (
              <button
                key={a.naira}
                type="button"
                className={`vj-pill${amount === a.naira ? " on" : ""}`}
                onClick={() => setAmount(a.naira)}
              >
                {a.label}
              </button>
            ))}
          </div>
          <div className="vj-pills">
            <button type="button" className={`vj-pill${sharePct === 10 ? " on" : ""}`} onClick={() => setSharePct(10)}>
              First 3 orders (10%)
            </button>
            <button type="button" className={`vj-pill${sharePct === 30 ? " on" : ""}`} onClick={() => setSharePct(30)}>
              After 3 orders (30%)
            </button>
          </div>
          <div className="vj-split">
            <div className="vj-box">
              <span className="vj-box-label">Paid before you start ({sharePct}%)</span>
              <span className="vj-box-val green">{fmtNaira(upfront)}</span>
            </div>
            <div className="vj-box">
              <span className="vj-box-label">Held until delivery ({100 - sharePct}%)</span>
              <span className="vj-box-val">{fmtNaira(balance)}</span>
            </div>
          </div>
          <p className="note" style={{ margin: 0, fontSize: 13 }}>
            Buyer pays before work begins. Founding vendors pay ₦0 seller fee for their first 6 months.
          </p>
        </div>
      ) : null}

      {tab === "store" ? (
        <div className="vj-card" role="tabpanel">
          <div className="vj-preview">
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <span className="founding-badge">Founding vendor</span>
              <span className="note" style={{ fontSize: 12, margin: 0 }}>· Verified business</span>
            </div>
            <strong style={{ fontSize: 16 }}>{previewName}</strong>
            <span className="note" style={{ fontSize: 13, margin: 0 }}>{previewMeta}</span>
          </div>
          <p className="note" style={{ margin: 0, fontSize: 13 }}>
            Shareable link &amp; QR code for your Instagram bio and WhatsApp so hesitant buyers pay safely from day one.
          </p>
        </div>
      ) : null}

      {tab === "trust" ? (
        <div className="vj-card" role="tabpanel">
          <ul className="vj-steps">
            <li>
              <span className="vj-step-n">✓</span>
              <span>No fake sellers undercutting you — every competitor is verified against CAC or bank ownership.</span>
            </li>
            <li>
              <span className="vj-step-n">✓</span>
              <span>Repeat buyers &amp; proven sellers win even up to 5% above the cheapest quote. Nobody can pay to rank higher.</span>
            </li>
          </ul>
        </div>
      ) : null}

      {tab === "leads" ? (
        <div className="vj-card" role="tabpanel">
          <ol className="vj-steps">
            <li>
              <span className="vj-step-n">1</span>
              <span>A buyer asks for what you sell — no ad spend or boosting needed.</span>
            </li>
            <li>
              <span className="vj-step-n">2</span>
              <span>Reply on one link in plain English; we format your quote cleanly.</span>
            </li>
            <li>
              <span className="vj-step-n">3</span>
              <span>Get your upfront payout straight to your bank account before you start work.</span>
            </li>
          </ol>
        </div>
      ) : null}
    </div>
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

/** Vendor registration: once, on a phone. Afterwards buyers' requests that match find them, and quoting is one message. */
export function VendorJoin({
  banks,
  banksError,
  signedInEmail,
  foundingSpotsLeft = 0,
}: {
  banks: Array<{ name: string; code: string }>;
  banksError: string | null;
  signedInEmail: string | null;
  foundingSpotsLeft?: number;
}) {
  const [f, setF] = useState<Fields>({ ...EMPTY, email: signedInEmail ?? "" });
  const send = useAction<Partial<Fields>, { id: string; businessName: string; foundingNumber: number | null }>("/api/vendors/register");
  const [founding, setFounding] = useState<number | null>(null);
  const [done, setDone] = useState<{ id: string; name: string } | null>(null);
  const [showPw, setShowPw] = useState(false);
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
          <div className="label">For vendors</div>
          <h1>Register once. Get paid before you start.</h1>
          <p className="note" style={{ margin: "2px 0 0" }}>
            Free to join. Verified buyers, staged payouts, and your own trust page from day one.
          </p>
          {foundingSpotsLeft > 0 ? (
            <div className="callout-codes" role="note" style={{ padding: "12px 14px" }}>
              <span className="founding-badge">Founding vendor · {foundingSpotsLeft} of 100 spots left</span>
              <p className="note" style={{ margin: "8px 0 0", fontSize: 13 }}>
                Permanent badge · <strong>0% seller fees for your first 6 months</strong> once fees start.
              </p>
            </div>
          ) : null}
          <VendorShowcase businessName={f.businessName} city={f.city} sells={f.sells} />
          {field("businessName", "Business name", { autoComplete: "organization" })}
          {field("phone", "Phone (where buyers' requests reach you)", { type: "tel", inputMode: "tel", autoComplete: "tel", placeholder: "0803 412 7781" })}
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
          {field("email", "Business email", { type: "email", inputMode: "email", autoComplete: "email" })}
          {signedInEmail ? (
            <p className="note" style={{ margin: 0, fontSize: 14 }}>
              This profile joins your account ({signedInEmail}).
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
          <button type="submit" className="btn" style={{ marginTop: 8 }} disabled={send.pending}>
            {send.pending ? <Spinner label="Registering" /> : "Register my business"}
          </button>
          <div aria-live="polite">{send.error && !Object.keys(issues).length ? <p className="form-error">{send.error.message}</p> : null}</div>
        </form>
      )}
    </main>
  );
}
