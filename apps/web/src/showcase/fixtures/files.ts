import { on } from "../fake-api.ts";

const file = (id: string, name: string, mediaType: string, size: number) => ({
  id,
  name,
  mediaType,
  size,
  createdAt: "2026-03-13T18:20:00.000Z",
});

const files = [
  file("f-devis", "Devis cuisine.pdf", "application/pdf", 184_320),
  file("f-convocation", "Convocation école.pdf", "application/pdf", 92_160),
  file("f-edf", "Facture électricité.pdf", "application/pdf", 71_680),
];

on(/^\/api\/workspaces\/[^/]+\/files$/, () => ({ files }));
on(/^\/api\/workspaces\/[^/]+\/artifacts$/, () => ({
  artifacts: [],
  making: [],
}));
on(/^\/api\/workspaces\/[^/]+\/projects$/, () => ({ projects: [] }));
