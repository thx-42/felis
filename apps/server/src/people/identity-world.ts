// A fictional world to try the identity rules on: none of these people exist.
import {
  bestCandidate,
  type Decision,
  decide,
  type Resolvable,
} from "./identity-resolve.ts";

type Field = { key: string; value: string };
const f = (key: string, value: string): Field => ({ key, value });

const acacias = "8 rue des Acacias, 77120 Coulommiers";
const foch = "14 avenue Foch, 94170 Le Perreux sur Marne";
const bellecour = "3 place Bellecour, 69002 Lyon";

export const world: Resolvable[] = [
  {
    kind: "person",
    names: ["M. DELMAS Paul"],
    facts: [
      f("Sexe", "homme"),
      f("Date de naissance", "1971-02-14"),
      f("Lieu de naissance", "Melun"),
      f("E-mail", "paul@exemple.fr"),
      f("Adresse", acacias),
      f("Téléphone", "06 11 22 33 44"),
    ],
  },
  {
    kind: "person",
    names: ["Mme DELMAS Nadia"],
    facts: [
      f("Sexe", "femme"),
      f("Date de naissance", "1974-06-02"),
      f("Adresse", acacias),
      f("Téléphone", "06 55 66 77 88"),
    ],
  },
  {
    kind: "person",
    names: ["DELMAS Eliott"],
    facts: [
      f("Date de naissance", "2005-09-12"),
      f("Adresse", acacias),
      f("École", "42"),
    ],
  },
  {
    kind: "person",
    names: ["DELMAS Sana"],
    facts: [f("Date de naissance", "2008-03-30"), f("Adresse", acacias)],
  },
  { kind: "person", names: ["M. ROSSI Luca"], facts: [f("Adresse", foch)] },
  { kind: "person", names: ["M. KARIMI Samir"], facts: [f("Adresse", foch)] },
  {
    kind: "person",
    names: ["Mme BERTRAND Claire"],
    facts: [f("Adresse", bellecour), f("Employeur", "Atelier Fictif")],
  },
  {
    kind: "person",
    names: ["M. PETIT Julien"],
    facts: [f("Date de naissance", "1988-11-03")],
  },
  { kind: "person", names: ["Mme ABADI Fatima"], facts: [] },
  { kind: "person", names: ["M. MARTIN Hugo"], facts: [] },
  { kind: "person", names: ["Mme MARTIN Julie"], facts: [] },
  { kind: "person", names: ["M. DURAND Louis"], facts: [] },
  { kind: "person", names: ["Mohamed BENALI"], facts: [] },
  {
    kind: "company",
    names: ["Maison Indigo SARL"],
    facts: [
      f("SIREN", "732829320"),
      f("Adresse", "5 rue du Port, 77000 Melun"),
      f("Ville", "Melun"),
    ],
  },
  { kind: "company", names: ["Atelier Fictif"], facts: [] },
  { kind: "company", names: ["Opérateur Lumen"], facts: [] },
];

export type Case = {
  title: string;
  name: string;
  data?: Field[];
  kind?: "person" | "company";
  /** What an attentive person would do with this reading. */
  expect: Decision;
  /** The name of the card it is, when it links or asks. */
  card?: string;
};

export function resolveIn(item: Case, linkAt = 85) {
  const kind = item.kind ?? "person";
  const best = bestCandidate(
    item.name,
    { kind, data: item.data ?? [] },
    world,
    linkAt,
  );
  return { best, decision: decide(best, linkAt, kind) };
}

export { acacias, bellecour, f, foch };
