import { z } from "zod";
import { fold } from "../documents/fold.ts";
import {
  objectKeys,
  objectKind,
  objectValue,
} from "../documents/object-clues.ts";
import { openField } from "../documents/open-clues.ts";
import type { MatchResult } from "./name-match.ts";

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

type ClueKind = "email" | "phone" | "siren" | "address";

function clueKind(key: string, value: string): [ClueKind, string] | null {
  const name = key
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
  const trimmed = value.trim();
  // Only a real address counts: "inconnu" in an e-mail field is no clue.
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return ["email", trimmed.toLowerCase()];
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
  if (
    /adresse|address|domicile|siege|localisation|location|rue|street/.test(name)
  ) {
    const address = norm(trimmed);
    return address === "" ? null : ["address", address];
  }
  return null;
}

type Profile = Map<string, Set<string>>;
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
  }
  return result;
}

export function frequencies(profiles: Profile[]) {
  const counts = new Map<string, number>();
  for (const profile of profiles)
    for (const [key, values] of profile)
      for (const value of values) {
        const token = JSON.stringify([key, value]);
        counts.set(token, (counts.get(token) ?? 0) + 1);
      }
  return (key: string, value: string) => {
    const count = counts.get(JSON.stringify([key, value])) ?? 0;
    return {
      count,
      weight: 1 + Math.log2((profiles.length + 1) / (1 + count)),
    };
  };
}

const typed = new Set<string>([
  ...keys,
  ...objectKeys,
  "email",
  "phone",
  "siren",
]);
// A value repeated under another label can support a question but is never a unique identity clue.
function crossLabels(input: Profile, candidate: Profile) {
  const other = new Map<string, string>();
  for (const [key, values] of candidate) {
    if (input.has(key) || typed.has(key)) continue;
    for (const value of values) {
      if (value.length >= 6 && /\p{L}/u.test(value)) other.set(value, key);
    }
  }
  const shared: string[] = [];
  for (const [key, values] of input) {
    if (candidate.has(key) || typed.has(key)) continue;
    for (const value of values) {
      const label = other.get(value);
      if (!label) continue;
      shared.push(`${key} ↔ ${label}`);
      other.delete(value);
      break;
    }
  }
  return shared;
}
export type Comparison = {
  similarity: number;
  calculation: string;
  shared: string[];
  direct: number;
  different: string[];
  unique: string[];
};
export function compareProfile(
  input: readonly Field[],
  candidate: Profile,
  name: MatchResult | undefined,
  weight: ReturnType<typeof frequencies>,
): Comparison {
  const profile = profileOf(input);
  const shared = crossLabels(profile, candidate),
    different: string[] = [],
    unique: string[] = [];
  let sum = (name?.score ?? 0) / 100,
    total = name ? 1 : 0;
  const indirect = shared.length;
  sum += indirect / 2;
  total += indirect / 2;
  for (const [key, values] of profile) {
    const known = candidate.get(key);
    if (!known) continue;
    const fixed = ["birthDate", "birthPlace", "sex", "siren"].includes(key);
    const hits = [...values].filter((v) => known.has(v));
    if (fixed && (hits.length !== 1 || known.size !== 1 || values.size !== 1)) {
      different.push(key);
      total += 1;
      continue;
    }
    if (!hits.length) {
      total += 1;
      continue;
    }
    const clues = hits.map((v) => weight(key, v));
    shared.push(key);
    if (
      clues.some((c) => c.count === 1) &&
      !["sex", "city", ...objectKeys].includes(key)
    )
      unique.push(key);
    const importance = Math.max(...clues.map((c) => c.weight));
    total += importance;
    sum += (importance * hits.length) / values.size;
  }
  return {
    similarity: total ? Math.round((100 * sum) / total) : 0,
    direct: shared.length - indirect,
    calculation: `${Number(sum.toFixed(3))} / ${Number(total.toFixed(3))}`,
    shared,
    different,
    unique,
  };
}
