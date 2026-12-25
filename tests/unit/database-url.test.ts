import { describe, expect, it } from "vitest";
import { normalizeDatabaseUrl } from "@/lib/database-url";

describe("normalizeDatabaseUrl", () => {
  it("rewrites sslmode aliases to verify-full to silence pg v9 warnings", () => {
    for (const mode of ["require", "prefer", "verify-ca"]) {
      const out = normalizeDatabaseUrl(`postgresql://u:p@ep-example.neon.tech/db?sslmode=${mode}&channel_binding=require`);
      const parsed = new URL(out);
      expect(parsed.searchParams.get("sslmode")).toBe("verify-full");
      expect(parsed.searchParams.get("channel_binding")).toBe("require");
    }
  });

  it("leaves verify-full, disable, missing sslmode, and uselibpqcompat urls untouched", () => {
    const unchanged = [
      "postgresql://u:p@host/db?sslmode=verify-full",
      "postgresql://u:p@host/db?sslmode=disable",
      "postgresql://u:p@localhost:5432/db",
      "postgresql://u:p@host/db?uselibpqcompat=true&sslmode=require",
      "not-a-url",
    ];
    for (const raw of unchanged) {
      expect(normalizeDatabaseUrl(raw)).toBe(raw);
    }
  });
});
