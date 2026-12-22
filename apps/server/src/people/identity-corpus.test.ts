import { expect, test } from "vitest";
import { acacias, type Case, f, foch, resolveIn } from "./identity-world.ts";

const cases: Case[] = [
  // The same person written another way: no question.
  {
    title: "capitals and order",
    name: "DELMAS PAUL",
    expect: "link",
    card: "M. DELMAS Paul",
  },
  {
    title: "civility spelled out",
    name: "Monsieur Paul DELMAS",
    expect: "link",
    card: "M. DELMAS Paul",
  },
  {
    title: "no civility, mixed case",
    name: "Paul Delmas",
    expect: "link",
    card: "M. DELMAS Paul",
  },
  {
    title: "typo in the family name",
    name: "Paul Delmass",
    expect: "link",
    card: "M. DELMAS Paul",
  },
  {
    title: "initial with the household's address",
    name: "P. DELMAS",
    data: [f("Adresse", acacias)],
    expect: "ask",
    card: "M. DELMAS Paul",
  },
  {
    title: "e-mail with a plus alias",
    name: "P. DELMAS",
    data: [f("E-mail", "paul+banque@exemple.fr")],
    expect: "link",
    card: "M. DELMAS Paul",
  },
  {
    title: "own phone",
    name: "M. P. DELMAS",
    data: [f("Téléphone", "0611223344")],
    expect: "link",
    card: "M. DELMAS Paul",
  },
  {
    title: "tenant again",
    name: "M. KARIMI Samir",
    data: [f("Adresse", foch)],
    expect: "link",
    card: "M. KARIMI Samir",
  },
  {
    title: "another transliteration of the same first name",
    name: "Muhammad BENALI",
    expect: "link",
    card: "Mohamed BENALI",
  },
  {
    title: "arabic spelling variant",
    name: "Mohammed BENALI",
    expect: "link",
    card: "Mohamed BENALI",
  },
  // Someone else: no question, a new card.
  {
    title: "co-tenant",
    name: "M. LAHDERI Mohamed",
    data: [f("Adresse", foch)],
    expect: "new",
  },
  {
    title: "another given name, same family and address",
    name: "DELMAS Lea",
    data: [f("Adresse", acacias)],
    expect: "new",
  },
  {
    title: "a woman of the family",
    name: "Mme DELMAS Lea",
    data: [f("Adresse", acacias)],
    expect: "new",
  },
  {
    title: "same given name, another family",
    name: "Paul MARTEL",
    data: [f("Adresse", acacias)],
    expect: "new",
  },
  { title: "the sex contradicts", name: "Mme DELMAS Paul", expect: "new" },
  {
    title: "homonym born another day",
    name: "Julien PETIT",
    data: [f("Date de naissance", "1990-05-05")],
    expect: "new",
  },
  { title: "unknown person", name: "Clara Vidal", expect: "new" },
  // Only a family name: it asks at most, never invents a link.
  {
    title: "a woman of the family",
    name: "Mme DELMAS",
    data: [f("Adresse", acacias)],
    expect: "ask",
  },
  {
    title: "a man of the family",
    name: "M. DELMAS",
    data: [f("Adresse", acacias)],
    expect: "ask",
  },
  {
    title: "a family without a known member",
    name: "M. VIDAL",
    data: [f("Adresse", acacias)],
    expect: "new",
  },
  {
    title: "accents and a second given name",
    name: "Monsieur Paul Émile Delmas",
    expect: "link",
    card: "M. DELMAS Paul",
  },
  {
    title: "German civility",
    name: "Herr Paul Delmas",
    expect: "link",
    card: "M. DELMAS Paul",
  },
  {
    title: "Arabic civility is not part of the name",
    name: "السيد Paul Delmas",
    expect: "link",
    card: "M. DELMAS Paul",
  },
  {
    title: "a neighbour of the same street, another family",
    name: "M. Hugo Perrin",
    data: [f("Adresse", acacias)],
    expect: "new",
  },
  {
    title: "same family initial only, another given name",
    name: "N. Delmas",
    expect: "ask",
  },
  {
    title: "a son written with the father's name",
    name: "M. Paul DELMAS (fils)",
    data: [f("Adresse", acacias)],
    expect: "new",
  },
  {
    title: "a first name alone is not the family's only man",
    name: "M. Paul",
    expect: "ask",
  },
  {
    title: "address with abbreviations",
    name: "Mme BERTRAND Claire",
    data: [f("Adresse", "3 pl. Bellecour, 69002 Lyon")],
    expect: "link",
    card: "Mme BERTRAND Claire",
  },
  {
    title: "father mark facing a card without one",
    name: "Paul DELMAS père",
    expect: "link",
    card: "M. DELMAS Paul",
  },
  {
    title: "a family name that looks like a particle",
    name: "Minh NGUYEN",
    data: [f("Adresse", acacias)],
    expect: "new",
  },
  {
    title: "a doctor's title against a patient's civility",
    name: "Dr Paul DELMAS",
    data: [f("Adresse", acacias)],
    expect: "ask",
  },
  {
    title: "wrong sex in another language",
    name: "Frau Paul Delmas",
    expect: "new",
  },
  // Companies.
  {
    title: "company by registry number",
    name: "Indigo Peinture",
    kind: "company",
    data: [f("SIREN", "732 829 320")],
    expect: "link",
    card: "Maison Indigo SARL",
  },
  {
    title: "company, legal form dropped",
    name: "MAISON INDIGO",
    kind: "company",
    expect: "link",
    card: "Maison Indigo SARL",
  },
  {
    title: "a neighbouring business of the same name pattern",
    name: "Atelier Indigo",
    kind: "company",
    expect: "new",
  },
  {
    title: "same company name in another town",
    name: "Maison Indigo SARL",
    kind: "company",
    data: [f("Ville", "Brest")],
    expect: "ask",
  },
  {
    title: "company with a generic word added",
    name: "Société Maison Indigo",
    kind: "company",
    expect: "link",
    card: "Maison Indigo SARL",
  },
  {
    title: "a prefix that is a first name, not part of the family",
    name: "Ben Delmas",
    expect: "new",
  },
  {
    title: "a child's birth date against a card without one",
    name: "Samir KARIMI",
    data: [f("Adresse", foch), f("Date de naissance", "2014-05-04")],
    expect: "ask",
  },
  {
    title: "company abbreviation",
    name: "Ets Indigo",
    kind: "company",
    data: [f("SIREN", "732 829 320")],
    expect: "link",
    card: "Maison Indigo SARL",
  },
  {
    title: "another company",
    name: "Maison Lumière",
    kind: "company",
    expect: "new",
  },
];

test.each(cases)("$title: $name", (item) => {
  const { best, decision } = resolveIn(item);
  expect(
    { decision, card: best?.candidate.names[0], score: best?.score },
    JSON.stringify(best?.clues),
  ).toMatchObject({
    decision: item.expect,
    ...(item.card ? { card: item.card } : {}),
  });
});
