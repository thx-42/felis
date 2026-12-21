import { expect, test } from "vitest";
import {
  type MatchCandidate,
  type MatchInput,
  matchScore,
} from "./name-match.ts";
import { frequencies, profileOf } from "./profile-match.ts";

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

test("uses independent contact evidence without treating a home or shared inbox as identity", () => {
  const data = [
    { key: "Téléphone", value: "06 12 34 56 78" },
    { key: "Adresse", value: "3 rue des Lilas" },
  ];
  const candidate = {
    ...teo,
    facts: [
      { key: "Phone", value: "+33 (0)6.12.34.56.78" },
      { key: "Adresse", value: "3 rue des Lilas" },
    ],
  };
  expect(matchScore({ name: "Theo Babou", data }, candidate)).toMatchObject({
    score: 95,
    reasons: ["oneLetter", "samePhone", "sameAddress"],
  });
  expect(matchScore({ name: "T. Babou", data }, candidate).score).toBeLessThan(
    90,
  );
  const inbox = [{ key: "email", value: "contact@example.com" }];
  expect(
    matchScore({ name: "Marie Curie", data: inbox }, { ...teo, facts: inbox })
      .score,
  ).toBeLessThan(90);
  expect(
    matchScore(
      {
        name: "Dupont Chauffage",
        data: [{ key: "SIREN", value: "552100554" }],
      },
      dupont,
    ).score,
  ).toBe(0);
});

test("arbitrary facts distinguish a profile without double counting aliases or shared objects", () => {
  const f = (key: string, value: string) => ({ key, value });
  const shared = [
    f("Adresse", "30 rue de la Tour Beaufort"),
    f("Ville", "Coulommiers"),
    f("Plaque", "AB-123-CD"),
  ];
  const data = [
    ...shared,
    f("Animal", "Plume"),
    f("Atelier", "Ferronnerie"),
    f("Naissance", "Melun"),
  ];
  const other = [...shared, f("Animal", "Lila")];
  const weights = frequencies([profileOf(data), profileOf(other)]);
  const match = (facts: typeof data) =>
    matchScore(
      { name: "Theo Babou", data },
      { names: ["Teo Babou"], facts },
      weights,
    );
  expect(match(data).unique).toEqual(["animal", "atelier", "naissance"]);
  expect(match(data).similarity).toBeGreaterThan(match(other).similarity);
  expect(match(data).score).toBeGreaterThanOrEqual(90);
  expect(match(other).score).toBeLessThan(90);
  expect(match([...data, ...data])).toEqual(match(data));
});
test("a contradictory birth date blocks even an exact name and missing data stays neutral", () => {
  const a = { key: "Date de naissance", value: "01/07/2000" };
  const result = matchScore(
    { name: "Teo Babou", data: [a] },
    { ...teo, facts: [{ key: "DOB", value: "2001-07-01" }] },
  );
  expect(result.reasons).toContain("conflict");
  expect(result.score).toBeLessThan(90);
  expect(matchScore({ name: "Teo Babou", data: [a] }, teo).different).toEqual(
    [],
  );
});

test("a nameless match on shared items is evidence, never automatic ownership", () => {
  const data = [
    { key: "plaque", value: "AB123CD" },
    { key: "IBAN", value: "FR1420041010050500013M02606" },
    { key: "ticket", value: "REF1234" },
  ];
  const result = matchScore({ name: "", data }, { ...teo, facts: data });
  expect(result.similarity).toBe(100);
  expect(result.score).toBeLessThan(90);
  expect(result.unique).toEqual([]);
});

test("equivalent values across novel fields help rank candidates without authorizing ownership", () => {
  const data = [
    { key: "Matière du prototype", value: "Céramique-alvéolée" },
    { key: "Atelier", value: "Cascade orange" },
  ];
  const facts = [
    { key: "Revêtement extérieur", value: "ceramique alveolee" },
    { key: "Groupe local", value: "Cascade orange" },
  ];
  const match = matchScore({ name: "Theo Babou", data }, { ...teo, facts });
  expect(match.shared).toHaveLength(2);
  expect(match.unique).toEqual([]);
  expect(match.score).toBeLessThan(90);
  expect(match.similarity).toBeGreaterThan(
    matchScore({ name: "Theo Babou", data }, teo).similarity,
  );
});

const home = {
  key: "Adresse",
  value: "12 rue des Tilleuls, 77120 Coulommiers",
};
const durand: MatchCandidate = {
  names: ["M. DURAND Paul"],
  facts: [home],
};
const score = (name: string, candidate: MatchCandidate, data = [home]) =>
  matchScore({ name, data }, candidate);

test("a civility is not a shared word: two tenants at one address stay two people", () => {
  const rossi = { names: ["M. ROSSI Luca"], facts: [home] };
  const result = score("M. KARIMI Samir", rossi);
  expect(result.score).toBeLessThan(50);
  expect(result.reasons).not.toContain("sameName");
});

test("the same name with another civility, case or order is the same name", () => {
  expect(score("DURAND PAUL", durand, []).score).toBeGreaterThanOrEqual(99);
  expect(score("Paul Durand", durand, []).score).toBeGreaterThanOrEqual(99);
  expect(
    score("Monsieur Paul DURAND", durand, []).score,
  ).toBeGreaterThanOrEqual(99);
});

test("same family name, another given name is a relative, not the same person", () => {
  const result = score("DURAND Lea", durand);
  expect(result.score).toBeLessThan(50);
  expect(result.reasons).toContain("differentWords");
});

test("another sex, even with the same family name and address, is another person", () => {
  const result = score("Mme DURAND", durand);
  expect(result.score).toBeLessThanOrEqual(25);
  expect(result.reasons).toContain("differentSex");
});

test("a family name alone, same sex and same address, may be that person", () => {
  expect(score("M. DURAND", durand).score).toBeGreaterThanOrEqual(50);
});
