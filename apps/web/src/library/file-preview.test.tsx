import type { DocumentDetail } from "@felis/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { FilePreview } from "./file-preview.tsx";

const doc: DocumentDetail = {
  path: "documents/a.txt",
  name: "a.txt",
  mediaType: "text/plain",
  type: null,
  date: "2026-12-21",
  status: "read",
  noteCount: 0,
  people: [],
  classifiedBy: null,
  summary: null,
  data: [],
  notes: [],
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
    <FilePreview scope="ws" doc={{ ...doc, status }} query="" />,
  );
  expect(html.includes("Bail signé")).toBe(shown);
});
