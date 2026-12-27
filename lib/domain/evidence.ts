import { DomainError } from "./errors";

/** Evidence attached to an order: a short note and an optional photo, checked before anything is stored. */

export const EVIDENCE_NOTE_MAX = 500;
export const EVIDENCE_PHOTO_MAX_BYTES = 700 * 1024;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export type PhotoPayload = { type: string; base64: string } | { type: string; bytes: Uint8Array<ArrayBuffer> };
export type EvidenceInput = { note: string; photo?: PhotoPayload | null };

export function decodePhoto(photo: EvidenceInput["photo"]): { bytes: Uint8Array<ArrayBuffer>; type: string } | null {
  if (!photo) return null;
  const normalizedType = photo.type === "image/jpg" ? "image/jpeg" : photo.type;
  if (!(PHOTO_TYPES as readonly string[]).includes(normalizedType)) throw new DomainError("photo_type", "Photos must be JPEG, PNG or WebP.", 400);
  const bytes = "bytes" in photo ? photo.bytes : new Uint8Array(Buffer.from(photo.base64, "base64"));
  if (bytes.byteLength === 0) throw new DomainError("photo_empty", "That photo couldn't be read.", 400);
  if (bytes.byteLength > EVIDENCE_PHOTO_MAX_BYTES) throw new DomainError("photo_too_big", "That photo is too large (700 KB at most).", 400);
  return { bytes, type: normalizedType };
}

export function cleanNote(raw: string): string {
  const note = raw.trim();
  if (!note) throw new DomainError("note_empty", "Add a short note.", 400);
  if (note.length > EVIDENCE_NOTE_MAX) throw new DomainError("note_too_long", `Notes are at most ${EVIDENCE_NOTE_MAX} characters.`, 400);
  return note;
}

