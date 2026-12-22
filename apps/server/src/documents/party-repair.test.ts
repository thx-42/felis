import { expect, test } from "vitest";
import { omittedPeople, repairName, repairParties } from "./party-repair.ts";

test("a civility the reading dropped is put back from the text", () => {
  expect(
    repairName(
      "Rafik BOUZID",
      "Locataires : Mme Inès et M. Rafik BOUZID, 7 rue Neuve",
    ),
  ).toBe("M. Rafik BOUZID");
  expect(
    repairName("Karim Rossi", "Médecin : Dr Karim Rossi, cardiologue"),
  ).toBe("Dr Karim Rossi");
});

test("a generation mark and a married name are kept", () => {
  expect(
    repairName(
      "Jean DURAND",
      "CONVOCATION\nM. Jean DURAND (fils), né le 03/06/2002",
    ),
  ).toBe("M. Jean DURAND (fils)");
  expect(
    repairName(
      "Julie MARCHAND",
      "Mme Julie MARCHAND épouse VIDAL, née MARCHAND le 04/09/1985",
    ),
  ).toBe("Mme Julie MARCHAND épouse VIDAL");
});

test("a name already complete, or absent from the text, is untouched", () => {
  expect(repairName("M. Paul DELMAS", "Facture de M. Paul DELMAS")).toBe(
    "M. Paul DELMAS",
  );
  expect(repairName("Paul DELMAS", "Facture sans nom")).toBe("Paul DELMAS");
  expect(repairName("Paul DELMAS", "Facture de Paul DELMAS")).toBe(
    "Paul DELMAS",
  );
});

test("what is ambiguous or not a mark is not added", () => {
  const two = "Le Dr Jean Martin reçoit. Patient : M. Jean Martin.";
  expect(repairName("Jean Martin", two)).toBe("Jean Martin");
  expect(repairName("Jean Martin", "Madame,\n\nJean Martin vous écrit")).toBe(
    "Jean Martin",
  );
  expect(repairName("Jean Martin", "Jean Martin, fils de Paul Martin")).toBe(
    "Jean Martin",
  );
  expect(repairName("Jean Martin", "Jean Martin Pereira")).toBe("Jean Martin");
  expect(repairName("Jean Martin", "Jean Martin SRL, société")).toBe(
    "Jean Martin",
  );
  expect(repairName("Jean Martin", "M. Jean Martinez et Jean Martin")).toBe(
    "Jean Martin",
  );
});

test("accents, reversed order and a civility already present are handled", () => {
  expect(repairName("Helene Durand", "Mme Hélène Durand")).toBe(
    "Mme Helene Durand",
  );
  expect(repairName("Jean Durand", "M. DURAND Jean")).toBe("M. Jean Durand");
  expect(repairName("Monsieur Jean Durand", "M. Jean Durand (fils)")).toBe(
    "Monsieur Jean Durand (fils)",
  );
  expect(
    repairName("Marie Durand", "Mme Marie Durand épouse Vidal née le 3 mai"),
  ).toBe("Mme Marie Durand épouse Vidal");
});

test("a text without any space does not stall the search", () => {
  const started = Date.now();
  repairName("Jean Martin", "あ".repeat(120_000));
  expect(Date.now() - started).toBeLessThan(500);
});

test("a mark is not added when two sightings disagree, and is when a later one carries it", () => {
  expect(
    repairName(
      "Néril Exemple",
      "Père : Néril Exemple (père). Fils : Néril Exemple (fils).",
    ),
  ).toBe("Néril Exemple");
  expect(
    repairName(
      "Néril Exemple",
      "Néril Exemple signe. Néril Exemple (fils) paie.",
    ),
  ).toBe("Néril Exemple (fils)");
});

test.each([
  ["M. Jean Exemple (père)", "Mme Jean Exemple (fils)"],
  ["Mme Ada Exemple épouse Rouge", "Mme Ada Exemple épouse Bleu"],
  ["ليلى بنت سالم", "السيدة ليلى بنت سالم"],
  ["Ali Ben Salem", "M. Ali Ben Salem Jr."],
  ["Lina Bint Salem", "Mme Lina Bint Salem"],
  ["Hélène Exemple", "Mme Hélène Exemple"],
])("corrects unambiguous marks on %s", (name, written) => {
  expect(repairName(name, `${written.normalize("NFD")} signe`)).toBe(written);
});

test("checks kind and counts omitted people without creating a party", () => {
  const base = { role: null, about: null, data: [] };
  const text = "Mme Lina Exemple, M. Paul Fictif, SARL Azur";
  const parties = repairParties(
    [
      { ...base, name: "Lina Exemple", kind: "company" },
      { ...base, name: "Azur", kind: "person" },
    ],
    text,
  );
  expect(parties).toMatchObject([
    { name: "Mme Lina Exemple", kind: "person" },
    { name: "Azur", kind: "company" },
  ]);
  expect(omittedPeople(parties, text)).toBe(1);
});

test("keeps companies, compound surnames and ordinary words distinct", () => {
  const company = {
    name: "Exemple",
    kind: "company" as const,
    role: null,
    about: null,
    data: [],
  };
  expect(
    repairParties([company], "M. Exemple, gérant de la SARL Exemple"),
  ).toEqual([company]);
  expect(repairName("Ada Exemple", "Ada Exemple épouse Le Gall signe")).toBe(
    "Ada Exemple épouse Le Gall",
  );
  expect(repairName("Ada Exemple", "Ada Exemple, épouse séparée")).toBe(
    "Ada Exemple",
  );
  expect(repairName("Mr John Example", "contact me John Example")).toBe(
    "Mr John Example",
  );
  expect(repairName("Ari Sen", "Ari Sen Jr. signe")).toBe("Ari Sen Jr.");
});

test("compares both name orders and detects missing generations", () => {
  expect(
    repairName("Ari Exemple", "M. Ari Exemple (père). Mme Exemple Ari (fils)."),
  ).toBe("Ari Exemple");
  expect(
    omittedPeople(
      [
        {
          name: "Ari Exemple (père)",
          kind: "person",
          data: [],
          role: null,
          about: null,
        },
      ],
      "M. Ari Exemple (père). M. Ari Exemple (fils).",
    ),
  ).toBe(1);
});

test("a logo's initials are no civility", () => {
  const [party] = repairParties(
    [
      {
        name: "Déménagements Rhône",
        kind: "company",
        role: null,
        about: null,
        data: [],
      },
    ],
    "DR Déménagements Rhône\n35 rue de l'Industrie",
  );
  expect(party).toMatchObject({ name: "Déménagements Rhône", kind: "company" });
});

test("a son listed beside a daughter is a kinship, not part of the name", () => {
  expect(
    repairName(
      "Paul Martin",
      "Héritiers : M. Paul Martin (fils) — Mme Anne Martin (fille)",
    ),
  ).toBe("M. Paul Martin");
});

test("a customer service desk is its company", () => {
  const [party] = repairParties(
    [
      {
        name: "Netflix — Service client",
        kind: "company",
        role: "émetteur",
        about: null,
        data: [],
      },
    ],
    "Netflix — Service client\nVotre facture",
  );
  expect(party).toMatchObject({ name: "Netflix", kind: "company" });
});

test("« M. MARTIN » keeps his civility: one letter is no logo", () => {
  expect(repairName("MARTIN", "Facture pour M. MARTIN")).toBe("M. MARTIN");
});
