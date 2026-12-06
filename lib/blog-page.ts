import { cookies } from "next/headers";
import { accountCookieName } from "@/lib/http/session";

/** Only whether a session cookie is present (no database call), the same check the home page makes. */
export async function blogSignedIn(): Promise<boolean> {
  return Boolean((await cookies()).get(accountCookieName())?.value);
}

const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });

/** "2026-12-05" as "5 December 2026". */
export function formatPostDate(iso: string): string {
  return dayFmt.format(new Date(`${iso}T00:00:00Z`));
}
