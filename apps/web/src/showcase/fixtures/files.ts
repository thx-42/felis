import { showcaseCopy } from "../copy.ts";
import { on } from "../fake-api.ts";

const copy = showcaseCopy();
const file = (id: string, name: string, mediaType: string, size: number) => ({
  id,
  name,
  mediaType,
  size,
  createdAt: "2026-03-13T18:20:00.000Z",
});

const files = [
  file("f-devis", copy.files.quote, "application/pdf", 184_320),
  file("f-convocation", copy.files.school, "application/pdf", 92_160),
  file("f-edf", copy.files.bill, "application/pdf", 71_680),
];

on(/^\/api\/workspaces\/[^/]+\/files$/, () => ({ files }));
on(/^\/api\/workspaces\/[^/]+\/artifacts$/, () => ({
  artifacts: [],
  making: [],
}));
on(/^\/api\/workspaces\/[^/]+\/projects$/, () => ({ projects: [] }));
