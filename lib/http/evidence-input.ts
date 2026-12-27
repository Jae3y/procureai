import { z } from "zod";
import { EVIDENCE_NOTE_MAX } from "@/lib/domain/evidence";

const PhotoSchema = z.union([
  z.object({ type: z.string().max(40), base64: z.string().min(1).max(1_000_000) }),
  z.object({ type: z.string().max(40), bytes: z.custom<Uint8Array<ArrayBuffer>>((v) => v instanceof Uint8Array), filename: z.string().max(120).optional() }),
]);

/** A note plus an optional photo, sent as JSON base64 or binary multipart/form-data (domain caps it at 700 KB). */
export const EvidenceBody = z.object({
  note: z.string().min(1).max(EVIDENCE_NOTE_MAX * 2),
  photo: PhotoSchema.nullish(),
});
export type EvidenceBodyT = z.output<typeof EvidenceBody>;
