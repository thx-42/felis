import { expect, test } from "vitest";
import {
  type MatchCandidate,
  type MatchInput,
  matchScore,
  type PartyKind,
} from "./name-match.ts";

const teo: MatchCandidate = { names: ["Teo Babou"], facts: [] };
const dupont: MatchCandidate = {
  names: ["Dupont Chauffage"],
  facts: [{ key: "SIREN", value: "732829320" }],
};

const cases: {
  title: string;
  input: MatchInput;
  candidate: MatchCandidate;
  min: number;
  max?: number;
  kind?: PartyKind;
}[] = [
  {
    title: "BABOU Teo",
    input: { name: "BABOU Teo", data: [] },
    candidate: teo,
    min: 99,
  },
  {
    title: "teo babou",
    input: { name: "teo babou", data: [] },
    candidate: teo,
    min: 99,
  },
  {
    title: "Theo BABOU",
    input: { name: "Theo BABOU", data: [] },
    candidate: teo,
    min: 50,
    max: 89,
  },
  {
    title: "Teo B.",
    input: { name: "Teo B.", data: [] },
    candidate: teo,
    min: 50,
    max: 89,
  },
  {
    title: "Theo BADOU",
    input: { name: "Theo BADOU", data: [] },
    candidate: teo,
    min: 50,
    max: 89,
  },
  {
    title: "T. Babou-Lemaire",
    input: { name: "T. Babou-Lemaire", data: [] },
    candidate: teo,
    min: 0,
    max: 49,
  },
  {
    title: "Marie Curie",
    input: { name: "Marie Curie", data: [] },
    candidate: teo,
    min: 0,
    max: 49,
  },
  {
    title: "DUPONT SARL with same SIREN",
    input: {
      name: "DUPONT SARL",
      data: [{ key: "SIREN", value: "732 829 320" }],
    },
    candidate: dupont,
    min: 90,
    kind: "company",
  },
  {
    title: "DUPONT CHAUFFAGE SARL",
    input: { name: "DUPONT CHAUFFAGE SARL", data: [] },
    candidate: dupont,
    min: 99,
    kind: "company",
  },
  {
    title: "ACME GMBH as a company",
    input: { name: "ACME GMBH", data: [] },
    candidate: { names: ["Acme"], facts: [] },
    min: 99,
    kind: "company",
  },
  {
    title: "João Sá is not auto-linked to João",
    input: { name: "João Sá", data: [] },
    candidate: { names: ["João"], facts: [] },
    min: 0,
    max: 89,
  },
  {
    title: "an all-zero SIREN is ignored",
    input: {
      name: "Paul Roux",
      data: [{ key: "SIREN", value: "000000000" }],
    },
    candidate: {
      names: ["Marie Curie"],
      facts: [{ key: "SIREN", value: "000000000" }],
    },
    min: 0,
    max: 49,
  },
  {
    title: "two different valid SIRENs never match",
    input: {
      name: "Dupont Chauffage",
      data: [{ key: "SIREN", value: "552032534" }],
    },
    candidate: dupont,
    min: 0,
    max: 49,
    kind: "company",
  },
  {
    title: "a shared e-mail alone caps a weak name at 89",
    input: {
      name: "Alice Martin",
      data: [{ key: "email", value: "contact@example.fr" }],
    },
    candidate: {
      names: ["Bob Martin"],
      facts: [{ key: "email", value: "contact@example.fr" }],
    },
    min: 89,
    max: 89,
  },
  {
    title: "a couple sharing an e-mail",
    input: {
      name: "Marie Dupont",
      data: [{ key: "email", value: "famille@example.fr" }],
    },
    candidate: {
      names: ["Marc Dupont"],
      facts: [{ key: "email", value: "famille@example.fr" }],
    },
    min: 89,
    max: 89,
  },
  {
    title: "an initial and the same e-mail",
    input: {
      name: "J. Dupont",
      data: [{ key: "email", value: "jean@example.fr" }],
    },
    candidate: {
      names: ["Jean Dupont"],
      facts: [{ key: "email", value: "jean@example.fr" }],
    },
    min: 95,
  },
  {
    title: "a French and international phone number",
    input: {
      name: "Paul Roux",
      data: [{ key: "tel", value: "+33 6 12 34 56 78" }],
    },
    candidate: {
      names: ["Marie Curie"],
      facts: [{ key: "phone", value: "06 12 34 56 78" }],
    },
    min: 75,
    max: 89,
  },
  {
    title: "J. Dupont vs Jean-Paul Dupont",
    input: { name: "J. Dupont", data: [] },
    candidate: { names: ["Jean-Paul Dupont"], facts: [] },
    min: 50,
    max: 89,
  },
  {
    title: "Joan Dupont is not Jean Dupont by itself",
    input: { name: "Joan Dupont", data: [] },
    candidate: { names: ["Jean Dupont"], facts: [] },
    min: 0,
    max: 89,
  },
  {
    title: "J. D. is not Jean Dupont by itself",
    input: { name: "J. D.", data: [] },
    candidate: { names: ["Jean Dupont"], facts: [] },
    min: 0,
    max: 89,
  },
  {
    title: "an unknown e-mail is no clue",
    input: { name: "Paul Roux", data: [{ key: "email", value: "inconnu" }] },
    candidate: {
      names: ["Marie Curie"],
      facts: [{ key: "email", value: "inconnu" }],
    },
    min: 0,
    max: 49,
  },
  {
    title: "a contract number is no SIREN",
    input: {
      name: "Paul Roux",
      data: [{ key: "contrat", value: "732829320" }],
    },
    candidate: {
      names: ["Marie Curie"],
      facts: [{ key: "contrat", value: "732829320" }],
    },
    min: 0,
    max: 49,
  },
];

test.each(cases)(
  "scores $title between $min and $max",
  ({ input, candidate, min, max, kind }) => {
    const result = matchScore(input, candidate, kind);
    expect(result.score).toBeGreaterThanOrEqual(min);
    expect(result.score).toBeLessThanOrEqual(max ?? 100);
  },
);
