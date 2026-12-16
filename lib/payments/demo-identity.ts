import { env } from "@/lib/env";
import { KoraClient } from "@/lib/kora/client";
import { payments } from "./index";
import type { PaymentProvider } from "./provider";

/**
 * Identity checks for a visitor's demo purchase: always simulated, so the demo never waits on a registry
 * that is down. The client below answers from fixtures and makes no network call for these two lookups;
 * results are stored as simulated, which puts the badge on screen and keeps them out of real purchases.
 */

type IdentityProvider = Pick<PaymentProvider, "id" | "identitySimulated" | "verifyBusiness" | "verifyBankAccount">;

function fixtures(): KoraClient {
  const e = env();
  return new KoraClient({ baseUrl: e.KORA_BASE_URL, secretKey: e.KORA_SECRET_KEY, publicKey: e.KORA_PUBLIC_KEY, simulateIdentity: true });
}

export function identityFor(purchase: { isDemo: boolean }): IdentityProvider {
  if (!purchase.isDemo) return payments();
  return {
    id: "kora",
    identitySimulated: true,
    async verifyBusiness(i) {
      const r = await fixtures().verifyCac(i);
      return { raw: r.raw, data: { reference: r.data.reference, name: r.data.name, companyStatus: r.data.company_status ?? null, keyPersonnel: r.data.key_personnel } };
    },
    async verifyBankAccount(i) {
      const a = await fixtures().verifyBankAccountBasic(i);
      return { raw: a.raw, data: { reference: a.data.reference, accountName: a.data.account_details.name } };
    },
  };
}
