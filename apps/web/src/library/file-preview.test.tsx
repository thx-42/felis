// @vitest-environment happy-dom
import type { DocumentDetail } from "@felis/shared";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { FilePreview } from "./file-preview.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: Root[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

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

const pdf: DocumentDetail = {
  ...doc,
  path: "documents/a.pdf",
  name: "a.pdf",
  mediaType: "application/pdf",
  text: null,
  read: "pdf-text",
  pages: 2,
};

async function renderFile(file: DocumentDetail): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () => {
    root.render(<FilePreview scope="ws" doc={file} query="" />);
  });
  return host;
}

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

test("a PDF is fetched, then shown through a blob URL", async () => {
  const fetchMock = vi.fn(
    async () =>
      new Response(new Blob(["%PDF-1.4"], { type: "application/pdf" }), {
        status: 200,
        headers: { "content-type": "application/pdf" },
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  const host = await renderFile(pdf);
  await vi.waitFor(async () => {
    await act(async () => undefined);
    expect(host.querySelector("iframe")?.getAttribute("src")).toMatch(/^blob:/);
  });
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/workspaces/ws/library/documents/file?path=documents%2Fa.pdf",
    expect.objectContaining({ credentials: "same-origin" }),
  );
});

test("a file that fails to download says it cannot be displayed", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("missing", { status: 404 })),
  );
  const host = await renderFile(pdf);
  await vi.waitFor(async () => {
    await act(async () => undefined);
    expect(host.textContent).toContain("Impossible d’afficher ce fichier.");
  });
  expect(host.querySelector("iframe")).toBeNull();
});
