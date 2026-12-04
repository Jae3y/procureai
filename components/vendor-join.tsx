"use client";

import { useState } from "react";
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
          <p className="note" style={{ margin: "4px 0 8px" }}>
            Buyers type what they need and ProcureAI sends the request to registered vendors who sell it. You reply in your own words. When a buyer picks you, 30% goes to your
            business account as soon as their payment is confirmed (10% on your first 3 orders), and the rest is held for you until delivery. Every finished order builds a record of
            deliveries and payments that you can show to other buyers, and buyers who ordered from you before ask you first. You also get a shareable public page and QR code for
            your Instagram bio and WhatsApp so hesitant buyers can pay you safely from day one. Registering is free.
          </p>
          {foundingSpotsLeft > 0 ? (
            <div className="callout-codes" role="note" style={{ margin: "4px 0 8px" }}>
              <span className="founding-badge">Founding vendor · {foundingSpotsLeft} of 100 spots left</span>
              <p className="note" style={{ margin: "10px 0 0", fontSize: 14 }}>
                Register now to lock in a permanent Founding Vendor badge and <strong>0% seller fees for your first 6 months</strong> once fees begin.
              </p>
            </div>
          ) : null}
          {field("businessName", "Business name", { autoComplete: "organization" })}
          {field("phone", "Phone (where buyers' requests reach you)", { type: "tel", inputMode: "tel", autoComplete: "tel", placeholder: "0803 412 7781" })}
          {field("sells", "What you sell", { placeholder: "e.g. T-shirts, printing, branded merch" })}
          {field("city", "City", { autoComplete: "address-level2", placeholder: "Owerri" })}
          {field("rcNumber", "CAC registration number (optional)", { placeholder: "RC1482093", autoCapitalize: "characters" })}
          {field("ownerName", f.rcNumber.trim() ? "Full name on your bank account (optional)" : "Full name on your bank account", { autoComplete: "name", placeholder: "e.g. Ngozi Okafor" })}
          <p className="note" style={{ margin: 0, fontSize: 14 }}>
            {f.rcNumber.trim()
              ? "Registered businesses are shown to buyers first."
              : "No CAC number? You can still sell on ProcureAI. We confirm with the bank that your payout account is in your name, and you're paid the same way as everyone: a first payment when the buyer's payment is confirmed and the rest on delivery. You can add a CAC number later."}
          </p>
          <div className="field">
            <label htmlFor="j-bankCode">Bank</label>
            <select id="j-bankCode" className="input" value={f.bankCode} onChange={set("bankCode")} aria-invalid={Boolean(issues.bankCode)} disabled={banks.length === 0}>
              <option value="">{banks.length ? "Choose your bank" : "Bank list unavailable"}</option>
              {banks.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.name}
                </option>
              ))}
            </select>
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
