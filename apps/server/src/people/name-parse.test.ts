import { expect, test } from "vitest";
import {
  generationOf,
  parseName,
  sexOfName,
  withoutHonorific,
} from "./name-parse.ts";

test("a civility becomes a sex and disappears from the words", () => {
  expect(parseName("M. DURAND Paul").people).toMatchObject([
    { sex: "m", words: ["durand", "paul"], family: ["durand"] },
  ]);
  expect(parseName("Mme Léa Martin").people[0]).toMatchObject({
    sex: "f",
    words: ["lea", "martin"],
  });
  expect(sexOfName("Frau Weber")).toBe("f");
  expect(sexOfName("Señor García")).toBe("m");
  expect(sexOfName("王先生")).toBe("m");
  expect(sexOfName("السيد محمد العلوي")).toBe("m");
  expect(sexOfName("السيدة فاطمة العلوي")).toBe("f");
  expect(parseName("السيد محمد العلوي").people[0]?.words).toEqual([
    "محمد",
    "العلوي",
  ]);
  expect(sexOfName("李女士")).toBe("f");
  expect(sexOfName("山田様")).toBeUndefined();
  expect(parseName("Dr. Paul Durand").people[0]?.sex).toBeUndefined();
});

test("a civility only counts at the start, an initial elsewhere stays a word", () => {
  expect(parseName("Paul M. Durand").people[0]?.words).toEqual([
    "paul",
    "m",
    "durand",
  ]);
  expect(parseName("M").people[0]?.words).toEqual(["m"]);
});

test("couples are two people who share the family name", () => {
  const couple = parseName("Mr et Mme DURAND");
  expect(couple.couple).toBe(true);
  expect(couple.people.map((p) => [p.sex, p.words, p.label])).toEqual([
    ["m", ["durand"], "Mr DURAND"],
    ["f", ["durand"], "Mme DURAND"],
  ]);
  expect(parseName("Herr und Frau Weber").people.map((p) => p.sex)).toEqual([
    "m",
    "f",
  ]);
  expect(parseName("Jean et Marie Dupont").people.map((p) => p.words)).toEqual([
    ["jean", "dupont"],
    ["marie", "dupont"],
  ]);
  expect(
    parseName("Jean Dupont et Marie Martin").people.map((p) => p.words),
  ).toEqual([
    ["jean", "dupont"],
    ["marie", "martin"],
  ]);
  expect(parseName("Dupont et Fils").couple).toBe(false);
});

test("a name in kanji is one word whether or not a space separates its parts", () => {
  expect(parseName("田中 太郎 様").people[0]?.words).toEqual(
    parseName("田中太郎").people[0]?.words,
  );
});

test("an East Asian honorific is not part of the card name", () => {
  expect(withoutHonorific("田中 太郎 様")).toBe("田中 太郎");
  expect(withoutHonorific("Marie Dupont")).toBe("Marie Dupont");
});

test("« M. et Mme Jean DURAND »: Jean is the husband, the wife has only the family name", () => {
  const { people } = parseName("M. et Mme Jean DURAND");
  expect(people[0]).toMatchObject({ sex: "m", words: ["jean", "durand"] });
  expect(people[1]).toMatchObject({ sex: "f", words: ["durand"] });
});

test("name prefixes stick to the family name and hyphenated first names stay whole", () => {
  expect(parseName("BEN ALI Karim").people[0]?.words).toEqual([
    "benali",
    "karim",
  ]);
  expect(parseName("EL AMRANI Sofia").people[0]?.family).toEqual(["elamrani"]);
  expect(parseName("Jean-Pierre Dupont").people[0]?.words).toEqual([
    "jean pierre",
    "dupont",
  ]);
});

test("a generation marker is read and kept out of the words", () => {
  expect(generationOf("M. Jean DURAND (fils)")).toBe("son");
  expect(generationOf("Jean Durand père")).toBe("father");
  expect(generationOf("Pierre Fils")).toBeUndefined();
  expect(parseName("M. Jean DURAND (fils)").people[0]?.words).toEqual([
    "jean",
    "durand",
  ]);
});

test("a lone family name that looks like a particle is kept", () => {
  expect(parseName("M. LE Minh").people[0]?.words).toEqual(["le", "minh"]);
  expect(parseName("Jean de la Tour").people[0]?.words).toEqual([
    "jean",
    "tour",
  ]);
});

test("an Arabic couple is two people sharing the family name", () => {
  const parsed = parseName("السيد والسيدة العلوي");
  expect(parsed.couple).toBe(true);
  expect(parsed.people.map((one) => one.sex)).toEqual(["m", "f"]);
});
