// @vitest-environment happy-dom
import type { PersonCardDetail } from "@felis/shared";
import { expect, test } from "vitest";
import { cleanBetweenTests, show, waitFor } from "../library/files-testing.tsx";

cleanBetweenTests();

import { CardSources } from "./card-sources.tsx";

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

test("sources group each fact under the file it came from, with true or false on the doubtful ones", async () => {
  const root = await show(<CardSources workspaceId="ws" card={card} />);
  await waitFor(() => root.querySelectorAll("section").length === 2);
  const [devis, manual] = [...root.querySelectorAll("section")];
  expect(devis?.textContent).toContain("Devis toiture");
  expect(devis?.textContent).toContain("Adresse12 rue des LilasSûr");
  expect(
    devis?.querySelector(
      'button[aria-label="M. et Mme Martin · Lien avec Léo : vrai"]',
    ),
  ).not.toBeNull();
  expect(manual?.textContent).toContain("Léo");
  expect(manual?.textContent).toContain("06 00 00 00 00");
});
