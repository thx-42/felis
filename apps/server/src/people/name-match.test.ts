import { expect, test } from "vitest";
import {
  type MatchCandidate,
  type MatchInput,
  matchScore,
} from "./name-match.ts";

const teo: MatchCandidate = { names: ["Teo Babou"], facts: [] };
const dupont: MatchCandidate = {
  names: ["Dupont Chauffage"],
  facts: [{ key: "SIREN", value: "123456789" }],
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
    min: 90,
  },
  {
    title: "Teo B.",
    input: { name: "Teo B.", data: [] },
    candidate: teo,
    min: 90,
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
      data: [{ key: "SIREN", value: "123 456 789" }],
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
];

test.each(cases)(
  "scores $title between $min and $max",
  ({ input, candidate, min, max }) => {
    const result = matchScore(input, candidate);
    expect(result.score).toBeGreaterThanOrEqual(min);
    expect(result.score).toBeLessThanOrEqual(max ?? 100);
  },
);
