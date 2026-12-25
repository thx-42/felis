import { fold } from "../documents/fold.ts";
import { profileOf } from "./profile-match.ts";

type Field = { key: string; value: string };

/** What tells who a card is: a wrong one would link the next files to the wrong card. */
const telling = new Set([
  "email",
  "phone",
  "address",
  "birthDate",
  "birthPlace",
  "sex",
  "siren",
  "nir",
  "iban",
  "account",
  "pan",
  "chip",
  "serial",
  "plate",
]);
const registration = /\b(?:siren|siret|tva|vat)\b/u;
const phone = /\b(?:tel|telephone|phone|portable|mobile|telefono|telefon)\b/u;
const email = /\b(?:e mail|email|mail|courriel|correo)\b/u;
const birth = /naissance|anniversaire|birth|nacimiento|cumpleanos|geburt/u;

/** Whether an unsure value is worth keeping apart until something proves it. */
export function identifiesCard(field: Field): boolean {
  const label = fold(field.key);
  return (
    [registration, phone, email, birth].some((one) => one.test(label)) ||
    [...profileOf([field]).keys()].some((key) => telling.has(key))
  );
}

/** « TVA: mentioned, no readable number », « 04 72 023 (cut) »: there is nothing to keep. */
export function saysNothing({ key, value }: Field): boolean {
  const label = fold(key);
  const digits = value.replace(/\D/gu, "").length;
  if (email.test(label)) return !/[^\s@]+@[^\s@]+\.[^\s@]+/u.test(value);
  if (phone.test(label)) return digits < 9;
  return registration.test(label) && digits < 8;
}
