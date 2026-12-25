import { createHmac, randomBytes } from "node:crypto";
import { z } from "zod";

// Session-local fingerprints never become durable, transferable identifiers.
const secret = randomBytes(32);
const iban = z.iban(),
  pan = z.creditCard();
const bank =
  /(?<![\w-])[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]{4}){2,7}[ -]?[A-Z0-9]{1,4}\b/giu;
const cards = /(?<![\w-])\d(?:[ -]?\d){11,18}(?![\w-])/g;
const account =
  /\b(?:n[°o]?\s*(?:de )?compte|compte(?: bancaire)?|account(?: number)?|kontonummer|cuenta)\s*[:#-]?\s*(\d(?:[ -]?\d){5,32}|[A-Z0-9][A-Z0-9-]{5,32})\b/giu;
const compact = (s: string) => s.toUpperCase().replace(/[ .-]/g, "");
export function token(kind: string, value: string) {
  return createHmac("sha256", secret)
    .update(kind)
    .update("\0")
    .update(value)
    .digest("hex");
}

// A company's registration numbers are public, and the surest way to know it.
const registry = /(?:siret|siren|rcs|tva)(?:[^0-9\n]{0,20})$/iu;
function isRegistry(digits: string, before: string): boolean {
  return (
    registry.test(before) &&
    // SIREN and French VAT are 9 and 11 digits; only a SIRET reaches 14.
    /^(?:\d{9}|\d{11}|\d{14})$/.test(digits)
  );
}

export function maskFinancial(text: string) {
  return text
    .replace(bank, (s, offset: number, all: string) => {
      // « FR44 732 829 320 » after « TVA » is a VAT number, not an IBAN.
      const vat =
        /tva[^0-9\n]{0,30}$/iu.test(all.slice(0, offset)) &&
        /^FR\d{11}$/.test(compact(s));
      return vat ? s : `••••${compact(s).slice(-4)}`;
    })
    .replace(cards, (s, offset: number, all: string) =>
      !isRegistry(compact(s), all.slice(Math.max(0, offset - 30), offset)) &&
      (/^\d{12,19}$|^\d{4}(?:[ -]\d{3,6}){2,4}$/.test(s) ||
        pan.safeParse(compact(s)).success)
        ? `••••${compact(s).slice(-4)}`
        : s,
    )
    .replace(account, (s: string, v: string) =>
      /\d/.test(v) ? s.replace(v, `••••${compact(v).slice(-4)}`) : s,
    );
}

const types = {
  iban: /\biban\b/i,
  pan: /^(?:carte(?: bancaire| bleue)?|credit card|card number|cb|pan)$/i,
  account: /\b(?:compte|account|kontonummer|cuenta)\b/i,
  plate:
    /immatriculation|plaque|license plate|registration plate|kennzeichen|matricula/i,
  chip: /puce|microchip|transpondeur/i,
  serial: /numero de serie|serial number|seriennummer|^vin$/i,
  receipt: /ticket|receipt|kassenbon/i,
  invoice: /facture|invoice|rechnung|factura/i,
};
type ObjectKind = keyof typeof types;
export const objectKeys = Object.keys(types) as ObjectKind[];
export function objectKind(key: string) {
  return objectKeys.find((k) => types[k].test(key));
}

export function objectValue(kind: ObjectKind, raw: string) {
  const v = compact(raw);
  if (!/^[A-Z0-9]{5,34}$/.test(v) || !/[0-9]/.test(v) || /^(.)\1+$/.test(v))
    return;
  if (kind === "iban" && !iban.safeParse(v).success) return;
  if (kind === "pan" && !pan.safeParse(v).success) return;
  if (kind === "chip" && !/^\d{15}$/.test(v)) return;
  if (kind === "plate" && !/[A-Z]/.test(v)) return;
  return token(kind, v);
}

export function objectClues(
  text: string,
  fields: readonly Field[] = textFields(text),
) {
  const found = new Map<string, string>();
  function add(kind: ObjectKind, raw: string, label: string) {
    const key = objectValue(kind, raw);
    if (key) found.set(key, `${label} · ••••${compact(raw).slice(-4)}`);
  }
  for (const [v] of text.matchAll(bank)) add("iban", v, "IBAN");
  // One SIRET in ten passes a card's check digit.
  for (const { 0: v, index } of text.matchAll(cards))
    if (!isRegistry(compact(v), text.slice(Math.max(0, index - 30), index)))
      add("pan", v, "CB");
  for (const [, v] of text.matchAll(account)) if (v) add("account", v, "#");
  for (const [v] of text.matchAll(/\b[A-Z]{2}[- ]\d{3}[- ][A-Z]{2}\b/gi))
    add("plate", v, "#");
  for (const field of fields) {
    const kind = objectKind(field.key.normalize("NFD").replace(/\p{M}/gu, ""));
    if (kind) add(kind, field.value, maskFinancial(field.key));
  }
  return found;
}

export type Field = { key: string; value: string };
export function textFields(text: string) {
  const fields: Field[] = [];
  for (const line of text.split(/\r?\n/)) {
    const [, key, value] =
      /^\s*([^:=：\t|]{1,80}?)\s*(?:[:=：\t|]|\s+[–—-]\s+)\s*(\S.*)$/u.exec(
        line,
      ) ?? [];
    if (key && value) fields.push({ key: key.trim(), value: value.trim() });
  }
  return fields;
}
