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
function token(kind: string, value: string) {
  return createHmac("sha256", secret)
    .update(kind)
    .update("\0")
    .update(value)
    .digest("hex");
}

export function maskFinancial(text: string) {
  return text
    .replace(bank, (s) => `••••${compact(s).slice(-4)}`)
    .replace(cards, (s) =>
      /^\d{12,19}$|^\d{4}(?:[ -]\d{3,6}){2,4}$/.test(s) ||
      pan.safeParse(compact(s)).success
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
const kinds = Object.keys(types) as ObjectKind[];
export function objectKind(key: string) {
  return kinds.find((k) => types[k].test(key));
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

export function objectClues(text: string) {
  const found = new Map<string, string>();
  function add(kind: ObjectKind, raw: string, label: string) {
    const key = objectValue(kind, raw);
    if (key) found.set(key, `${label} · ••••${compact(raw).slice(-4)}`);
  }
  for (const [v] of text.matchAll(bank)) add("iban", v, "IBAN");
  for (const [v] of text.matchAll(cards)) add("pan", v, "CB");
  for (const [, v] of text.matchAll(account)) if (v) add("account", v, "#");
  for (const [v] of text.matchAll(/\b[A-Z]{2}[- ]\d{3}[- ][A-Z]{2}\b/gi))
    add("plate", v, "#");
  for (const line of text.split(/\r?\n/)) {
    const [, key, value] =
      /^\s*([^:=]{1,60})\s*[:=]\s*(.{5,48})\s*$/.exec(line) ?? [];
    if (!key || !value) continue;
    const kind = objectKind(key.normalize("NFD").replace(/\p{M}/gu, ""));
    if (kind) add(kind, value, maskFinancial(key));
    else if (
      /^[\p{L} -]+$/u.test(key) &&
      /\p{L}/u.test(value) &&
      !/montant|prix|total|amount|date|address|adresse|password|secret|token|mot de passe|iban|carte|card|phone|mail|tél|nom|name/i.test(
        key,
      ) &&
      maskFinancial(value) === value
    ) {
      const field = key.trim().toLowerCase();
      const v = value.trim().toLowerCase().normalize("NFC");
      if (v.length >= 5 && !/^(?:unknown|inconnu|non renseigné|aucun)$/.test(v))
        found.set(token(field, v), key.trim());
    }
  }
  return found;
}
