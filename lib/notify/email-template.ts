import { COMPANY_LINE } from "@/lib/legal";
import { SITE_URL } from "@/lib/seo";

/**
 * One look for every email ProcureAI sends: a plain-text version (what spam filters and some phones
 * read) and a simple HTML version built from tables and inline styles, which is what email apps
 * reliably render. Every value is escaped; nothing a user typed can become markup.
 */

export type EmailContent = {
  heading: string;
  paragraphs: string[];
  button?: { label: string; url: string };
  /** Small print under the button, e.g. "If you didn't ask for this, ignore this email." */
  footnote?: string;
  /** Who it's from, under the button: a person's first name, or "The ProcureAI team". */
  signoff?: string;
  /** Marketing and check-in emails carry a one-click way out. */
  unsubscribeUrl?: string;
};

/**
 * Typography: Fraunces (a warm, high-contrast serif) for the wordmark and headings, Inter for body copy.
 * Apple Mail, iOS Mail and most webmail-on-mobile load them from Google Fonts; Gmail and Outlook ignore
 * web fonts, so each stack falls back to a deliberate system face (Georgia for headings, Helvetica Neue/Arial for body).
 */
export const EMAIL_FONT_HEADING = "'Fraunces',Georgia,'Times New Roman',serif";
export const EMAIL_FONT_BODY = "'Inter','Helvetica Neue',Helvetica,Arial,sans-serif";
export const EMAIL_FONTS_URL = "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Inter:wght@400;600&display=swap";

/** Absolute HTTPS URL of the header logo (public/email/logo.png: 80px PNG, shown at 40px for sharp screens). Email apps need a full URL on our own domain. */
export const EMAIL_LOGO_URL = `${SITE_URL}/email/logo.png`;

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function renderEmail(c: EmailContent): { text: string; html: string } {
  const text = [c.heading, "", ...c.paragraphs.flatMap((p) => [p, ""]), ...(c.button ? [`${c.button.label}: ${c.button.url}`, ""] : []), ...(c.signoff ? [c.signoff, ""] : []), ...(c.footnote ? [c.footnote, ""] : []), "ProcureAI", COMPANY_LINE, ...(c.unsubscribeUrl ? [`Don't want these emails? ${c.unsubscribeUrl}`] : [])].join("\n");

  const p = (s: string) => `<p style="margin:0 0 16px;font:400 16px/1.55 ${EMAIL_FONT_BODY};color:#3d3a33;">${escapeHtml(s)}</p>`;
  const button = c.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr><td style="background:#16150f;border-radius:999px;"><a href="${escapeHtml(c.button.url)}" style="display:inline-block;padding:14px 26px;font:600 15px/1 ${EMAIL_FONT_BODY};color:#f6f3ec;text-decoration:none;">${escapeHtml(c.button.label)}</a></td></tr></table>
       <p style="margin:0 0 16px;font:400 13px/1.5 ${EMAIL_FONT_BODY};color:#6b675c;">Or paste this link into your browser:<br><span style="word-break:break-all;color:#3d3a33;">${escapeHtml(c.button.url)}</span></p>`
    : "";
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><link href="${EMAIL_FONTS_URL}" rel="stylesheet"><style>@import url('${EMAIL_FONTS_URL}');</style></head><body style="margin:0;padding:0;background:#f6f3ec;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f3ec;padding:32px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fffdf8;border:1px solid #ddd7c9;border-radius:14px;">
<tr><td style="padding:28px 32px 8px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding:0 12px 0 0;vertical-align:middle;"><img src="${EMAIL_LOGO_URL}" width="40" height="40" alt="ProcureAI logo" style="display:block;width:40px;height:40px;border:0;outline:none;text-decoration:none;"></td><td style="vertical-align:middle;font:700 20px/1 ${EMAIL_FONT_HEADING};color:#16150f;letter-spacing:-0.02em;">ProcureAI</td></tr></table></td></tr>
<tr><td style="padding:16px 32px 8px;">
<h1 style="margin:0 0 18px;font:700 26px/1.2 ${EMAIL_FONT_HEADING};color:#16150f;letter-spacing:-0.02em;">${escapeHtml(c.heading)}</h1>
${c.paragraphs.map(p).join("\n")}
${button}
${c.signoff ? p(c.signoff) : ""}
${c.footnote ? `<p style="margin:0 0 8px;font:400 13px/1.5 ${EMAIL_FONT_BODY};color:#6b675c;">${escapeHtml(c.footnote)}</p>` : ""}
</td></tr>
<tr><td style="padding:16px 32px 28px;border-top:1px solid #ddd7c9;font:400 12px/1.5 ${EMAIL_FONT_BODY};color:#6b675c;">${escapeHtml(COMPANY_LINE)}<br>You're receiving this because of your ProcureAI account.${c.unsubscribeUrl ? ` <a href="${escapeHtml(c.unsubscribeUrl)}" style="color:#6b675c;">Stop these emails</a>.` : ""}</td></tr>
</table></td></tr></table></body></html>`;
  return { text, html };
}
