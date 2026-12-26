// @vitest-environment happy-dom
import type { PersonCardDetail } from "@felis/shared";
import { expect, test } from "vitest";
import { cleanBetweenTests, show, waitFor } from "../library/files-testing.tsx";
import { CardFacts } from "./card-sources.tsx";

cleanBetweenTests();

const fact = {
  source: "Devis",
  sourceDocPath: "documents/devis.pdf",
  confidence: 100,
  addedByMemberId: null,
  addedAt: "2026-12-01T00:00:00.000Z",
  confirmed: true,
};
const card: PersonCardDetail = {
  id: "parents",
  kind: "person",
  name: "M. et Mme Martin",
  circleId: "c",
  status: "provisional",
  memberId: null,
  originDocPath: "documents/devis.pdf",
  createdByMemberId: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  facts: [
    { ...fact, id: "f1", key: "Adresse", value: "12 rue des Lilas" },
    {
      ...fact,
      id: "f2",
      key: "Lien avec Léo",
      value: "Parents",
      confirmed: false,
      confidence: 85,
    },
    {
      ...fact,
      id: "f3",
      key: "Téléphone",
      value: "06 00 00 00 00",
      source: "Léo",
      sourceDocPath: null,
    },
  ],
  notes: [],
  names: [],
  aliases: [],
  documents: [
    {
      path: "documents/devis.pdf",
      name: "Devis toiture",
      type: "Devis",
      date: "2026-11-25",
    },
  ],
};

test("each fact links to the file it came from, with true or false on the doubtful ones", async () => {
  const root = await show(<CardFacts workspaceId="ws" card={card} />);
  await waitFor(() => root.querySelectorAll(".m-row").length === 3);
  const [address, link, phone] = [...root.querySelectorAll(".m-row")];
  expect(address?.textContent).toContain("Adresse : 12 rue des Lilas");
  expect(address?.querySelector("a")?.textContent).toBe("Devis toiture");
  expect(address?.textContent).toContain("Sûr");
  for (const answer of ["vrai", "faux"]) {
    const label = `M. et Mme Martin · Lien avec Léo : ${answer}`;
    expect(link?.querySelector(`[aria-label="${label}"]`)).not.toBeNull();
  }
  expect(phone?.textContent).toContain("Téléphone : 06 00 00 00 00");
  expect(phone?.querySelector("a")).toBeNull();
});
