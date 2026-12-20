import { createHash, randomBytes } from "node:crypto";

/** No 0, 1, I, L or O, which look alike when typed. */
export const codeAlphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const prefixAlphabet = "ABCDEFGHJKMNPQRSTUVWXYZ";

export function randomChars(length: number, alphabet: string): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let index = 0; index < length; index += 1) {
    out += alphabet.charAt((bytes[index] ?? 0) % alphabet.length);
  }
  return out;
}

export function normalizeCode(text: string): string {
  return text.trim().toUpperCase();
}

/** Codes are kept hashed: the database never holds one that works. */
export function hashCode(code: string): string {
  return createHash("sha256").update(code, "utf8").digest("hex");
}
