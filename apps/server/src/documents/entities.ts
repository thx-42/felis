import type { Entity } from "@felis/shared";
import { normalizedPartyName } from "../people/name-match.ts";
import { fold } from "./fold.ts";
import { maskFinancial } from "./object-clues.ts";

export { fold };
export function personName(label: string) {
  const couple = /^(?:m(?:onsieur)?\.?\s+(?:et|&)\s+m(?:me|adame))\b/i.test(
    label,
  );
  const parts = label
    .replace(/^(?:(?:monsieur|madame|mme|m|et|&)\.?\s+)+/i, "")
    .trim()
    .split(/\s+/);
  const family =
    parts.find((word) => /^\p{Lu}{2,}$/u.test(word)) ?? parts.at(-1) ?? "";
  return {
    family: fold(family),
    value: (couple ? "couple:" : "") + parts.map(fold).sort().join(" "),
  };
}

export function named(label: string, company: boolean, source: string): Entity {
  return {
    kind: company ? "company" : "name",
    label,
    source,
    ...(company ? { value: normalizedPartyName(label) } : personName(label)),
  };
}

const streets =
  /(?<![\d,.])(\d{1,5})\s*(?:bis|ter)?[\s,]+((?:rue|r\.?|avenue|av\.?|boulevard|bd\.?|chemin|route|place|allee|allée|impasse)\s+[^;,\n\d]{1,80})/giu;
const streetTypes: Record<string, string> = {
  r: "rue",
  av: "avenue",
  bd: "boulevard",
  allee: "allee",
};
const stopwords = new Set(["de", "la", "le", "les", "du", "des", "d", "l"]);

/** A French social security number: its middle reads like a phone number. */
export const socialNumber =
  /(?<!\d)[12] ?\d\d ?(?:0[1-9]|1[0-2]) ?\d[\dAB] ?\d{3} ?\d{3}(?: ?\d\d)?(?!\d)/g;

/** A canonical street key: "30 rue tour beaufort 77120", whatever the
 * punctuation, case, articles or a repeated street type. The postal code may
 * sit up to 120 characters further on (bills often put another field between). */
function address(number: string, street: string, after: string) {
  const postal = /(?<!\d)(\d{5})(?!\d)/.exec(after.slice(0, 120))?.[1];
  if (!postal) return "";
  const words = fold(street)
    .split(" ")
    .map((word) => streetTypes[word] ?? word)
    .filter(
      (word, index, all) => !stopwords.has(word) && word !== all[index - 1],
    );
  const [type, ...name] = words;
  const rest = name.filter((word) => word !== type);
  return rest.length ? `${number} ${type} ${rest.join(" ")} ${postal}` : "";
}

export function entities(text: string, source: string, key = ""): Entity[] {
  text = maskFinancial(text);
  const result: Entity[] = [];
  function add(kind: Entity["kind"], label: string, value: string) {
    if (value) result.push({ kind, label, value, source });
  }
  for (const match of text.matchAll(streets)) {
    const [label, number = "", street = ""] = match;
    const after = text.slice((match.index ?? 0) + label.length);
    add("address", label.trim(), address(number, street.trim(), after));
  }
  for (const [label] of text
    .replace(socialNumber, " ")
    .matchAll(
      /(?<!\d)(?:(?:\+|00)33\s*(?:\(0\))?|0)[ .-]?[1-9](?:[ .-]?\d){8}(?!\d)/g,
    )) {
    add("phone", label, `+33${label.replace(/\D/g, "").slice(-9)}`);
  }
  for (const [label] of text.matchAll(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi))
    add("email", label, label.toLowerCase());
  for (const [, label] of `${key} ${text}`.matchAll(
    /\b(?:siren|siret|vat|tva(?: intracommunautaire)?)\s*[:#-]?\s*((?:FR[\s-]*\w{2}[\s-]*)?\d(?:[ .-]?\d){8}(?:(?:[ .-]?\d){5})?)(?!\d)/gi,
  )) {
    if (!label) continue;
    const id = label.replace(/[ .-]/g, "").toUpperCase();
    add("identifier", label, id);
    if (id.length > 9)
      add(
        "identifier",
        label,
        id.startsWith("FR") ? id.slice(4) : id.slice(0, 9),
      );
  }
  if (key && !text.includes("••••")) structured(result, key, text, source);
  return result;
}

/**
 * "1.234,56" and "1,234.56" are the same amount: the last mark is the decimal
 * one, unless it repeats or three digits follow it ("1.234", "1,234,567").
 */
function plainAmount(text: string): string {
  return text.replace(/\d[\d.,]*\d/g, (number) => {
    const at = Math.max(number.lastIndexOf("."), number.lastIndexOf(","));
    if (at < 0) return number;
    const whole = number.slice(0, at);
    const rest = number.slice(at + 1);
    const thousands =
      rest.length === 3 &&
      whole !== "0" &&
      !/[.,]/.test(whole.replaceAll(number.charAt(at), ""));
    const digits = whole.replace(/[.,]/g, "");
    return thousands ? digits + rest : `${digits}.${rest}`;
  });
}

function structured(
  result: Entity[],
  key: string,
  label: string,
  source: string,
) {
  const field = fold(key);
  const value = label.trim();
  const date = /^(\d\d)[./-](\d\d)[./-](\d{4})$/.exec(value);
  if (date || /^\d{4}-\d\d-\d\d$/.test(value))
    result.push({
      kind: "date",
      value: date ? [date[3], date[2], date[1]].join("-") : value,
      label,
      source,
    });
  else if (
    /€|\$|£|\b(?:eur|usd|gbp)\b/i.test(value) ||
    /montant|amount|total|prix|price/.test(field)
  ) {
    if (/\d/.test(value))
      result.push({
        kind: "money",
        label,
        source,
        value: plainAmount(value.replace(/\s/g, ""))
          .replace("€", "EUR")
          .toUpperCase(),
      });
  } else if (/reference|numero|number|\bref\b/.test(field) && value.length >= 4)
    result.push({ kind: "reference", label, source, value: fold(value) });
  else if (/^(?:nom complet|full name|name|nom)$/.test(field))
    result.push(named(label, false, source));
}
