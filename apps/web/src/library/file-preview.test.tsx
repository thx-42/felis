import type { DocumentDetail } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { FilePreview } from "./file-preview.tsx";

const doc: DocumentDetail = {
  path: "documents/a.txt",
  name: "a.txt",
  title: null,
  addedBy: null,
  mediaType: "text/plain",
  type: null,
  date: "2026-12-21",
  status: "read",
  stage: "done",
  problem: null,
  position: null,
  noteCount: 0,
  people: [],
  classifiedBy: null,
  summary: null,
  data: [],
  notes: [],
  parties: [],
  next: null,
  text: "Bail signé",
  read: "plain",
  pages: 1,
};

test.each([
  ["read", true],
  ["waiting", true],
  ["unclassified", true],
  ["pending", false],
  ["failed", false],
] as const)("a %s file is shown: %s", (status, shown) => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <FilePreview scope="ws" doc={{ ...doc, status }} query="" />
    </QueryClientProvider>,
  );
  expect(html.includes("Bail signé")).toBe(shown);
});
