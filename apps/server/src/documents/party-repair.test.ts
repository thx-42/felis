import { expect, test } from "vitest";
import { repairName } from "./party-repair.ts";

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
