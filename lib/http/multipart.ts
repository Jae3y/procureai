import { sha256Hex } from "@/lib/crypto";
import { DomainError } from "@/lib/domain/errors";

/**
 * Streaming-bounded `multipart/form-data` reader for mobile & web binary uploads.
 * Refuses bodies over `maxBytes` with 413 as bytes arrive (never buffers unbounded uploads in memory),
 * normalises mobile image MIME labels, and returns both parsed fields and a deterministic hash input for idempotency.
 */

export type MultipartBinary = {
  type: string;
  bytes: Uint8Array<ArrayBuffer>;
  filename: string;
};

export type MultipartOptions = {
  maxBodyBytes: number;
  fileFields?: ReadonlyArray<string>;
  booleanFields?: ReadonlyArray<string>;
};

const IMAGE_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export function imageTypeFor(reported: string, filename: string): string {
  const clean = reported.toLowerCase().split(";")[0]!.trim();
  if (clean === "image/jpg") return "image/jpeg";
  if (clean === "image/jpeg" || clean === "image/png" || clean === "image/webp") return clean;
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  return IMAGE_BY_EXT[ext] ?? clean;
}

export async function readBytesLimited(req: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export function isMultipartRequest(req: Request): boolean {
  const ct = (req.headers.get("content-type") ?? "").toLowerCase();
  return ct.startsWith("multipart/form-data");
}

export async function parseMultipartRequest(
  req: Request,
  opts: MultipartOptions,
): Promise<{ fields: Record<string, unknown>; rawFingerprint: string }> {
  const rawBytes = await readBytesLimited(req, opts.maxBodyBytes);
  if (rawBytes === null) {
    throw new DomainError("body_too_large", "That request is too large.", 413);
  }
  const contentType = req.headers.get("content-type") ?? "multipart/form-data";
  let form: FormData;
  try {
    const bounded = new Request("http://multipart.local/", {
      method: "POST",
      headers: { "content-type": contentType },
      body: rawBytes,
    });
    form = await bounded.formData();
  } catch {
    throw new DomainError("bad_multipart", "The multipart form upload could not be read.", 400);
  }

  const fileSet = new Set(opts.fileFields ?? []);
  const boolSet = new Set(opts.booleanFields ?? []);
  const fields: Record<string, unknown> = {};
  const fingerprintParts: string[] = [];

  for (const [key, value] of form.entries()) {
    if (typeof value === "string") {
      if (boolSet.has(key)) {
        const lower = value.trim().toLowerCase();
        fields[key] = lower === "true" || lower === "1" ? true : lower === "false" || lower === "0" ? false : value;
      } else {
        fields[key] = value;
      }
      fingerprintParts.push(`${key}=s:${value}`);
    } else {
      if (fileSet.size > 0 && !fileSet.has(key)) {
        fields[key] = value.name;
        continue;
      }
      const bytes = new Uint8Array(await value.arrayBuffer());
      if (bytes.byteLength === 0) continue;
      const filename = value.name || `${key}.bin`;
      const normalizedType = imageTypeFor(value.type, filename);
      const binary: MultipartBinary = {
        type: normalizedType,
        bytes,
        filename,
      };
      fields[key] = binary;
      const digest = sha256Hex(Buffer.from(bytes).toString("base64"));
      fingerprintParts.push(`${key}=f:${normalizedType}:${bytes.byteLength}:${digest}`);
    }
  }

  return {
    fields,
    rawFingerprint: fingerprintParts.sort().join("\n"),
  };
}
