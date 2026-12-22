// Generated spellings of fictional people: the same person must link whatever
// the writing, and nobody else may ever be linked or asked about.
import { expect, test } from "vitest";
import { bestCandidate, decide, type Resolvable } from "./identity-resolve.ts";
import { f } from "./identity-world.ts";

type Person = { given: string; family: string; sex: "m" | "f"; home: string };
const people: Person[] = [
  {
    given: "Étienne",
    family: "Marchand",
    sex: "m",
    home: "4 rue du Lac, 74000 Annecy",
  },
  {
    given: "Élodie",
    family: "Marchand",
    sex: "f",
    home: "4 rue du Lac, 74000 Annecy",
  },
  {
    given: "Hugo",
    family: "Marchand",
    sex: "m",
    home: "4 rue du Lac, 74000 Annecy",
  },
  {
    given: "Nadia",
    family: "Haddad",
    sex: "f",
    home: "9 impasse des Fleurs, 31000 Toulouse",
  },
  {
    given: "Samir",
    family: "Haddad",
    sex: "m",
    home: "9 impasse des Fleurs, 31000 Toulouse",
  },
  {
    given: "Thérèse",
    family: "Lemoine",
    sex: "f",
    home: "22 boulevard Carnot, 59000 Lille",
  },
  {
    given: "Jean-Pierre",
    family: "Vasseur",
    sex: "m",
    home: "1 place de la Mairie, 67000 Strasbourg",
  },
  {
    given: "Anna",
    family: "Kowalski",
    sex: "f",
    home: "17 rue Garibaldi, 69006 Lyon",
  },
  {
    given: "Marc",
    family: "Kowalski",
    sex: "m",
    home: "30 rue Pasteur, 13001 Marseille",
  },
  {
    given: "Yuki",
    family: "Tanaka",
    sex: "f",
    home: "5 rue des Roses, 35000 Rennes",
  },
  {
    given: "Lucas",
    family: "Giraud",
    sex: "m",
    home: "12 chemin Vert, 44000 Nantes",
  },
  {
    given: "Sofia",
    family: "Moreau",
    sex: "f",
    home: "8 avenue Jaurès, 33000 Bordeaux",
  },
];
const civ = (p: Person) => (p.sex === "m" ? "M." : "Mme");
const cards: Resolvable[] = people.map((p) => ({
  kind: "person",
  names: [`${civ(p)} ${p.family.toUpperCase()} ${p.given}`],
  facts: [f("Adresse", p.home)],
}));
const bare = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "");

const strong = (p: Person) => [
  `${p.family.toUpperCase()} ${p.given.toUpperCase()}`,
  `${p.given} ${p.family}`,
  `${bare(p.given)} ${bare(p.family)}`.toLowerCase(),
  `${p.sex === "m" ? "Monsieur" : "Madame"} ${p.given} ${p.family.toUpperCase()}`,
  `${p.family} ${p.given}`,
];
const resolve = (name: string, p: Person) => {
  const best = bestCandidate(
    name,
    { kind: "person", data: [f("Adresse", p.home)] },
    cards,
    85,
  );
  return { best, decision: decide(best, 85, "person") };
};

test("every spelling of a known person links to their card", () => {
  const failures: string[] = [];
  for (const p of people)
    for (const name of strong(p)) {
      const { best, decision } = resolve(name, p);
      const expected = cards[people.indexOf(p)]?.names[0];
      if (decision !== "link" || best?.candidate.names[0] !== expected)
        failures.push(`${name} -> ${decision} ${best?.candidate.names[0]}`);
    }
  expect(failures).toEqual([]);
});

test("another person never links, relatives and homonyms included", () => {
  const wrong: string[] = [];
  for (const p of people)
    for (const other of people) {
      if (p === other) continue;
      for (const name of strong(other)) {
        const { best, decision } = resolve(name, other);
        if (
          decision === "link" &&
          best?.candidate.names[0] === cards[people.indexOf(p)]?.names[0] &&
          p !== other
        )
          wrong.push(`${name} linked to ${p.given} ${p.family}`);
      }
    }
  expect(wrong).toEqual([]);
});

test("a stranger of the same family but another given name at the same home is new", () => {
  const stranger: Person = {
    given: "Paulin",
    family: "Marchand",
    sex: "m",
    home: "4 rue du Lac, 74000 Annecy",
  };
  expect(
    resolve(`M. ${stranger.family.toUpperCase()} ${stranger.given}`, stranger)
      .decision,
  ).toBe("new");
});

test("a typo or an initial never links the wrong card, and the right one is at least asked", () => {
  const off: string[] = [];
  for (const p of people) {
    const dropped = (word: string) => word.slice(0, 2) + word.slice(3);
    const spellings = [
      `${p.given} ${dropped(p.family)}`,
      `${dropped(p.given)} ${p.family}`,
      `${p.given[0]}. ${p.family}`,
    ];
    for (const name of spellings) {
      const { best, decision } = resolve(name, p);
      const expected = cards[people.indexOf(p)]?.names[0];
      const there = best?.candidate.names[0];
      if (decision === "link" && there !== expected)
        off.push(`${name} LINKED ${there}`);
      if (decision === "new") off.push(`${name} -> new`);
    }
  }
  expect(off).toEqual([]);
});

test("the card list order never changes the answer", () => {
  for (const p of people) {
    for (const name of [...strong(p), `${p.given[0]}. ${p.family}`]) {
      const answer = (list: Resolvable[]) => {
        const best = bestCandidate(
          name,
          { kind: "person", data: [f("Adresse", p.home)] },
          list,
          85,
        );
        return `${decide(best, 85, "person")} ${best?.candidate.names[0]} ${best?.score}`;
      };
      expect(answer([...cards].reverse())).toBe(answer(cards));
    }
  }
});

test("companies match across legal forms and punctuation, never on the form alone", () => {
  const firms: Resolvable[] = [
    { kind: "company", names: ["Boulangerie Dupré SARL"], facts: [] },
    { kind: "company", names: ["Garage Lumen SAS"], facts: [] },
    { kind: "company", names: ["Cabinet Nova SARL"], facts: [] },
  ];
  const run = (name: string) => {
    const best = bestCandidate(name, { kind: "company", data: [] }, firms, 85);
    return {
      decision: decide(best, 85, "company"),
      card: best?.candidate.names[0],
    };
  };
  expect(run("BOULANGERIE DUPRE")).toEqual({
    decision: "link",
    card: "Boulangerie Dupré SARL",
  });
  expect(run("Garage Lumen")).toEqual({
    decision: "link",
    card: "Garage Lumen SAS",
  });
  expect(run("Atelier Orion SARL").decision).toBe("new");
});

test("a name written like one card joins it, not the cousin it is a nickname of", () => {
  const cousins: Resolvable[] = [
    {
      kind: "person",
      names: ["M. Thomas Azur"],
      facts: [f("Date de naissance", "04/11/1992")],
    },
    {
      kind: "person",
      names: ["Tom Azur"],
      facts: [
        f("Date de naissance", "23/03/2014"),
        f("Téléphone", "06 12 34 56 78"),
      ],
    },
  ];
  const run = (data: ReturnType<typeof f>[]) => {
    const best = bestCandidate(
      "Tom Azur",
      { kind: "person", data },
      cousins,
      85,
    );
    return `${decide(best, 85, "person")} ${best?.candidate.names[0]}`;
  };
  expect(run([])).toBe("link Tom Azur");
  expect(run([f("Téléphone", "06 12 34 56 81")])).toBe("link Tom Azur");
  expect(run([f("Date et heure de naissance", "23/03/2014 à 16 h 45")])).toBe(
    "link Tom Azur",
  );
  expect(run([f("Date de naissance", "04/11/1992")])).not.toBe("link Tom Azur");
});
