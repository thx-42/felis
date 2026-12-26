import { fold } from "./fold.ts";
import {
  type Field,
  maskFinancial,
  objectKind,
  objectValue,
  textFields,
  token,
} from "./object-clues.ts";

const privateKey =
  /password|secret|token|mot de passe|passphrase|pin code|cvv|cryptogramme|cle privee|api key|contraseña|passwort|contrasena|密码|パスワード/i;
const empty =
  /^(?:unknown|inconnu|non renseigne|aucun|none|null|n a|oui|non|yes|no|true|false)$/;

// Labels and values of a closed vocabulary say what kind of thing something
// is, not which one: they would tie every document that mentions a madame.
const categoryField =
  /^(?:civilite|titre|sexe|genre|gender|sex|forme juridique|qualite|fonction|role|statut|type|categorie|nom|prenom|name|nationalite|situation familiale)\b/;
const categoryValue =
  /^(?:monsieur|madame|mademoiselle|homme|femme|masculin|feminin|male|female|mister|miss|sarl|sasu|eurl|sas|sci|president|presidente|gerant|gerante|salarie|salariee|eleve|etudiant|etudiante|medecin|patient|patiente|client|cliente|locataire|proprietaire|titulaire|souscripteur|beneficiaire)$/;

const maxQuote = 60;
const shortened = (text: string) =>
  text.length > maxQuote ? `${text.slice(0, maxQuote).trimEnd()}…` : text;

// A short value needs its field. A distinctive value can reappear under a different label or in prose.
export function openField({ key, value }: Field) {
  const field = fold(key),
    v = fold(value);
  if (
    !field ||
    !v ||
    empty.test(v) ||
    categoryField.test(field) ||
    categoryValue.test(v) ||
    privateKey.test(field) ||
    privateKey.test(v) ||
    maskFinancial(key) !== key ||
    maskFinancial(value) !== value ||
    /[•*]|\{\{vault:/i.test(value)
  )
    return;
  const kind = objectKind(field);
  if (
    kind &&
    (["iban", "pan", "account"].includes(kind) || objectValue(kind, value))
  )
    return;
  if (
    /\p{Sc}|\b(?:eur|usd|gbp|jpy|cny)\b/iu.test(value) ||
    /^\d{1,4} \d{1,2} \d{1,4}$/.test(v) ||
    /^(?:montant|prix|total|amount|price|date)\b/.test(field)
  )
    return;
  const portable =
    /\p{L}/u.test(v) &&
    (v.length >= 5 ||
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]{3}/u.test(v));
  return {
    id: token(portable ? "value" : `field:${field}`, v),
    phrase: portable ? v : "",
    label: `${key.trim()} · ${shortened(value.trim())}`,
  };
}

// Unknown references in free text have no required prefix, length convention or domain.
export function* freeClues(text: string) {
  for (const line of text.split(/\r?\n/)) {
    if (privateKey.test(fold(line)) || line.includes("{{vault:")) continue;
    const [item] = textFields(line);
    if (item && objectKind(fold(item.key))) continue;
    const safe = maskFinancial(line);
    for (const [code] of safe.matchAll(
      /[\p{L}\p{N}]+(?:[-_/.][\p{L}\p{N}]+)*/gu,
    )) {
      if (
        code.length >= 6 &&
        /\p{L}/u.test(code) &&
        /\d/u.test(code) &&
        !/^\w{8}-\w{4}-\w{4}-\w{4}-\w{12}$/.test(code)
      )
        yield {
          id: token("value", fold(code)),
          label: `# · ••••${code.slice(-4)}`,
          phrase: "",
        };
    }
    for (const [, quote] of safe.matchAll(/[«“「"]([^»”」"]+)[»”」"]/gu)) {
      if (
        quote &&
        fold(quote).length >= 5 &&
        /\p{L}/u.test(quote) &&
        !quote.includes("••••")
      )
        yield {
          id: token("value", fold(quote)),
          label: `« ${shortened(quote.trim())} »`,
          phrase: fold(quote),
        };
    }
  }
}

// Keep the most specific passages per file rather than retaining the archive in memory.
export function passages(text: string) {
  const best = new Map<string, string>();
  for (const line of text.split(/[\r\n.!?。！？]+/u)) {
    if (privateKey.test(fold(line)) || /[\d@{}•:=：]/u.test(line)) continue;
    const words = line.match(/[\p{L}\p{M}]+/gu) ?? [];
    for (let i = 3; i < words.length; i++) {
      const span = words.slice(i - 3, i + 1);
      if (
        span.some((w) => w.length > 30) ||
        span.filter((w) => w.length >= 5).length < 3
      )
        continue;
      const label = span.join(" ");
      if (label.length < 24) continue;
      best.set(fold(label), label);
      if (best.size > 128) trim(best);
    }
  }
  trim(best);
  return best;
}
function trim(best: Map<string, string>) {
  if (best.size <= 64) return;
  const sorted = [...best.keys()].sort(
    (a, b) => b.length - a.length || a.localeCompare(b),
  );
  for (const key of sorted.slice(64)) best.delete(key);
}
