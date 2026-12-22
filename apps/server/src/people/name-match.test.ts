import { expect, test } from "vitest";
import { statsOf } from "./identity-stats.ts";
import { type MatchCandidate, matchScore } from "./name-match.ts";

const f = (key: string, value: string) => ({ key, value });
// Twelve other people, so that a single match is not the only one in the world.
const crowd: MatchCandidate[] = Array.from({ length: 12 }, (_, n) => ({
  names: [`Personne${String.fromCharCode(97 + n)} Fictif${n}`],
  facts: [],
}));
const teo: MatchCandidate = { names: ["Teo Babou"], facts: [] };
const dupont: MatchCandidate = {
  names: ["Dupont Chauffage"],
  facts: [f("SIREN", "732829320")],
};
const stats = (...cards: MatchCandidate[]) => statsOf([...cards, ...crowd]);
const score = (
  name: string,
  candidate: MatchCandidate,
  data: { key: string; value: string }[] = [],
) => matchScore({ name, data }, candidate, stats(candidate));

test.each([
  ["BABOU Teo", 95, 100],
  ["teo babou", 95, 100],
  ["Theo BABOU", 50, 89],
  ["Teo B.", 50, 99],
  ["Theo BADOU", 30, 89],
  ["T. Babou-Lemaire", 50, 89],
  ["Marie Curie", 0, 49],
])("scores %s between %i and %i", (name, min, max) => {
  const result = score(name, teo);
  expect(result.score).toBeGreaterThanOrEqual(min);
  expect(result.score).toBeLessThanOrEqual(max);
});

test("companies match by registry number or by name without legal form", () => {
  const data = [f("SIREN", "732 829 320")];
  expect(score("DUPONT SARL", dupont, data).score).toBeGreaterThanOrEqual(90);
  const company = (name: string) =>
    matchScore({ name, kind: "company", data: [] }, dupont, stats(dupont));
  expect(company("DUPONT CHAUFFAGE SARL").score).toBeGreaterThanOrEqual(95);
  const other = score("Dupont Chauffage", dupont, [f("SIREN", "552100554")]);
  expect(other.score).toBe(0);
  expect(other.reasons).toContain("differentSiren");
});

test("an unknown e-mail, a contract number or a shared inbox is no identity", () => {
  const unknown = [f("email", "inconnu")];
  const marie = { names: ["Marie Curie"], facts: unknown };
  expect(score("Paul Roux", marie, unknown).score).toBeLessThan(50);
  const contract = [f("contrat", "732829320")];
  expect(
    score("Paul Roux", { ...marie, facts: contract }, contract).score,
  ).toBeLessThan(50);
  const inbox = [f("email", "contact@example.com")];
  expect(
    score("Marie Curie", { ...teo, facts: inbox }, inbox).score,
  ).toBeLessThan(90);
});

test("an own phone settles a doubtful name, a home address does not", () => {
  const facts = [
    f("Phone", "+33 (0)6.12.34.56.78"),
    f("Adresse", "3 rue des Lilas"),
  ];
  const candidate = { ...teo, facts };
  const phone = [f("Téléphone", "06 12 34 56 78")];
  const address = [f("Adresse", "3 rue des Lilas")];
  expect(
    score("Theo Babou", candidate, [...phone, ...address]).score,
  ).toBeGreaterThanOrEqual(90);
  expect(score("T. Babou", candidate, address).score).toBeLessThan(90);
  const landline = [f("Téléphone", "01 64 00 00 11")];
  const home = { ...teo, facts: landline };
  expect(score("Theo Babou", home, landline).score).toBeLessThan(90);
});

test("free facts that nobody else has tell a profile apart, aliases never count twice", () => {
  const shared = [
    f("Adresse", "30 rue de la Tour Beaufort, 77120 Coulommiers"),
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
  const withData = { ...teo, facts: data };
  const match = (facts: typeof data) =>
    matchScore(
      { name: "Theo Babou", data },
      { names: ["Teo Babou"], facts },
      statsOf([withData, { ...teo, facts: other }, ...crowd]),
    );
  expect(match(data).score).toBeGreaterThanOrEqual(90);
  expect(match(other).score).toBeLessThan(90);
  expect(match(data).similarity).toBeGreaterThan(match(other).similarity);
  expect(match([...data, ...data])).toEqual(match(data));
});

test("a contradictory birth date contradicts even an exact name; missing data stays neutral", () => {
  const born = f("Date de naissance", "01/07/2000");
  const result = score(
    "Teo Babou",
    { ...teo, facts: [f("DOB", "2001-07-01")] },
    [born],
  );
  expect(result.reasons).toContain("conflict");
  expect(result.score).toBeLessThan(50);
  expect(score("Teo Babou", teo, [born]).different).toEqual([]);
});

test("a nameless match on shared items is evidence, never automatic ownership", () => {
  const data = [
    f("plaque", "AB123CD"),
    f("IBAN", "FR1420041010050500013M02606"),
    f("ticket", "REF1234"),
  ];
  const result = matchScore(
    { name: "", data },
    { ...teo, facts: data },
    stats({ ...teo, facts: data }),
  );
  expect(result.score).toBeLessThan(50);
  expect(result.householdOnly).toBe(true);
});

test("a value repeated under another label is a hint that helps rank", () => {
  const data = [
    f("Matière du prototype", "Céramique-alvéolée"),
    f("Atelier", "Cascade orange"),
  ];
  const facts = [
    f("Revêtement extérieur", "ceramique alveolee"),
    f("Groupe local", "Cascade orange"),
  ];
  const withFacts = { ...teo, facts };
  const match = matchScore(
    { name: "Theo Babou", data },
    withFacts,
    stats(withFacts),
  );
  expect(match.shared.filter((k) => k.includes("↔"))).toHaveLength(2);
  expect(match.similarity).toBeGreaterThan(score("Theo Babou", teo).similarity);
});
