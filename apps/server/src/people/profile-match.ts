import { z } from "zod";
import { fold } from "../documents/fold.ts";
import { objectKind, objectValue } from "../documents/object-clues.ts";
import { openField } from "../documents/open-clues.ts";

type Field = { key: string; value: string };
const labels = {
  birthDate:
    /^(?:date de naissance|ne le|nee le|birth date|date of birth|dob|fecha de nacimiento|geburtsdatum|生年月日|出生日期)$/,
  birthPlace:
    /^(?:(?:lieu|ville|commune) de naissance|ne a|nee a|place of birth|birthplace|birth city|lugar de nacimiento|geburtsort|出生地)$/,
  city: /^(?:ville|commune|ville de residence|city|town|ciudad|stadt|市区町村|城市)$/,
  school:
    /^(?:ecole|etablissement(?: scolaire)?|universite|school|university|escuela|schule|学校|大学)$/,
  employer: /^(?:employeur|employer|empleador|arbeitgeber|勤務先|雇主)$/,
  sex: /^(?:sexe|sex|sexo|geschlecht|性別|性别)$/,
  address:
    /^(?:adresse(?: postale| personnelle| de domicile)?|address|domicile|street|direccion|anschrift|adresse du domicile|住所|地址)$/,
};
type Key = keyof typeof labels;
const keys = Object.keys(labels) as Key[];
const norm = (value: string) => fold(value.normalize("NFKC"));
function normalized(k: Key, value: string) {
  const v = norm(value);
  if (!v || /^(inconnu|unknown|n a|non renseigne|neant|none|nc)$/.test(v))
    return;
  if (k === "birthDate") {
    const iso = v
      .replace(/^(\d\d) (\d\d) (\d{4})$/, "$3 $2 $1")
      .replaceAll(" ", "-");
    return z.iso.date().safeParse(iso).data;
  }
  if (k === "sex") {
    if (/^(m|h|homme|masculin|male|男)$/.test(v)) return "m";
    if (/^(f|femme|feminin|female|女)$/.test(v)) return "f";
    return;
  }
  if (k === "address")
    return /^\d+ .{5,}/.test(v)
      ? v
          .replace(/\br\b/g, "rue")
          .replace(/\bav\b/g, "avenue")
          .replace(/\bbd\b/g, "boulevard")
          .replace(/\bpl\b/g, "place")
          .replace(/\bch\b/g, "chemin")
          .replace(/\bimp\b/g, "impasse")
          .replace(/\ball\b/g, "allee")
          .replace(/\brte\b/g, "route")
          .replace(/\bcrs\b/g, "cours")
          .replace(/(\p{L})str\b/gu, "$1strasse")
          .replace(/\bst\b/g, "saint")
          .replace(/\bste\b/g, "sainte")
      : undefined;
  if (k === "school") return v.replace(/^(?:ecole|school|campus) 42$/, "42");
  return v;
}

/** SIREN numbers carry a Luhn check digit. */
function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

type ClueKind = "email" | "phone" | "siren" | "address" | "nir";

function clueKind(key: string, value: string): [ClueKind, string] | null {
  const name = key
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
  const trimmed = value.trim();
  // Only a real address counts: "inconnu" in an e-mail field is no clue.
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return ["email", trimmed.toLowerCase().replace(/\+[^@]*@/u, "@")];
  }
  if (/tel|phone|portable|mobile|gsm/.test(name)) {
    const digits = trimmed
      .replace(/\D/g, "")
      .replace(/^0033/, "33")
      .replace(/^330(?=\d{9}$)/, "33")
      .replace(/^0(?=[1-9]\d{8}$)/, "33");
    return digits.length >= 9 && digits.length <= 15 ? ["phone", digits] : null;
  }
  // A SIREN only from a field named so, and valid: a contract number is not.
  if (/siren|siret/.test(name)) {
    const digits = trimmed.replace(/\D/g, "");
    const siren = digits.slice(0, 9);
    return (digits.length === 9 || digits.length === 14) &&
      !/^0+$/.test(siren) &&
      luhn(siren)
      ? ["siren", siren]
      : null;
  }
  // The French social security number: 13 digits (and a 2-digit key).
  if (/securitesociale|nir|insee|socialsecurity|ssn/.test(name)) {
    const digits = trimmed.replace(/\s/g, "");
    return /^[12]\d{12}(?:\d{2})?$/.test(digits)
      ? ["nir", digits.slice(0, 13)]
      : null;
  }
  if (
    /adresse|address|domicile|siege|localisation|location|rue|street/.test(name)
  ) {
    const address = norm(trimmed);
    return address === "" ? null : ["address", address];
  }
  return null;
}

export type Profile = Map<string, Set<string>>;
export function profileOf(fields: readonly Field[]) {
  const result: Profile = new Map();
  for (const { key, value } of fields) {
    const label = norm(key);
    if (!label) continue;
    const kind = keys.find((k) => labels[k].test(label));
    const clue = clueKind(key, value);
    const object = objectKind(label);
    if (!kind && !clue && !object && !openField({ key, value })) continue;
    const k = object ?? kind ?? clue?.[0] ?? label;
    const v = object
      ? objectValue(object, value)
      : kind
        ? normalized(kind, value)
        : (clue?.[1] ?? norm(value));
    if (!v || /^(inconnu|unknown|n a|non renseigne|neant|none|nc)$/.test(v))
      continue;
    const set = result.get(k) ?? new Set<string>();
    set.add(v);
    result.set(k, set);
    // The first digit of a social security number is the sex.
    if (k === "nir" && !result.has("sex"))
      result.set("sex", new Set([v.startsWith("1") ? "m" : "f"]));
  }
  return result;
}
