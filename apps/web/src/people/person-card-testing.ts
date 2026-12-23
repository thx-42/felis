import type { PersonCardDetail } from "@felis/shared";

export const circles = [
  { id: "c1", name: "Famille", position: 0 },
  { id: "c2", name: "Maison et artisans", position: 1 },
];

export const memberDetail: PersonCardDetail = {
  id: "card-lea",
  kind: "member",
  name: "Léa Martin",
  circleId: "c1",
  status: "confirmed",
  memberId: "m2",
  originDocPath: null,
  createdByMemberId: null,
  createdAt: "2026-12-20T09:00:00.000Z",
  facts: [
    {
      id: "f1",
      key: "Anniversaire",
      value: "12 mai",
      source: "saisi par Teo",
      sourceDocPath: null,
      confidence: 100,
      addedByMemberId: "m1",
      addedAt: "2026-12-20T09:10:00.000Z",
      confirmed: true,
    },
  ],
  notes: [],
  names: [],
  aliases: [],
  documents: [],
};

export const entityDetail: PersonCardDetail = {
  id: "card-agence",
  kind: "company",
  name: "Agence Durand",
  circleId: "c2",
  status: "provisional",
  memberId: null,
  originDocPath: "documents/devis.pdf",
  createdByMemberId: "m1",
  createdAt: "2026-12-20T09:20:00.000Z",
  facts: [],
  notes: [],
  names: [],
  aliases: [],
  documents: [],
};

export const summaries = [memberDetail, entityDetail].map((card) => ({
  id: card.id,
  kind: card.kind,
  name: card.name,
  circleId: card.circleId,
  status: card.status,
  memberId: card.memberId,
  originDocPath: card.originDocPath,
  createdByMemberId: card.createdByMemberId,
  createdAt: card.createdAt,
}));
