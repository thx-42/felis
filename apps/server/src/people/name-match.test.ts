import { expect, test } from "vitest";
import {
  type MatchCandidate,
  type MatchInput,
  matchScore,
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
  },
  {
    title: "DUPONT CHAUFFAGE SARL",
    input: { name: "DUPONT CHAUFFAGE SARL", data: [] },
    candidate: dupont,
    min: 99,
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
  ({ input, candidate, min, max }) => {
    const result = matchScore(input, candidate);
    expect(result.score).toBeGreaterThanOrEqual(min);
    expect(result.score).toBeLessThanOrEqual(max ?? 100);
  },
);
