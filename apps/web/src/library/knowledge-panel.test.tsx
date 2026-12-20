// @vitest-environment happy-dom
import type { Knowledge } from "@felis/shared";
import { act } from "react";
import { expect, test, vi } from "vitest";
import { FilesTab } from "./files-tab.tsx";
import { buttonByText, detail, json, show, waitFor } from "./files-testing.tsx";
import { KnowledgePanel } from "./knowledge-panel.tsx";

const graph: Knowledge = {
  nodes: [
    { id: detail.path, label: "Devis", kind: "file" },
    { id: "leo", label: "Léo Martin", kind: "person" },
    { id: "address", label: "12 rue des Lilas", kind: "value" },
  ],
  edges: [
    {
      from: detail.path,
      to: "leo",
      kind: "address",
      label: null,
      confirmed: true,
      evidence: "12 rue des Lilas",
      sources: [detail.path, "fact"],
      confidence: 100,
    },
    {
      from: "leo",
      to: "address",
      kind: "address",
      label: null,
      confirmed: true,
      evidence: "12 rue des Lilas",
      sources: ["fact"],
      confidence: 100,
    },
  ],
};

test("the links tab explains a related card", async () => {
  vi.stubGlobal("fetch", async (url: string) =>
    json(
      url.includes("/knowledge")
        ? graph
        : url.includes("/follow-ups")
          ? []
          : detail,
    ),
  );
  const root = await show(<FilesTab workspaceId="ws" file={detail.path} />);
  await waitFor(() => !!root.querySelector('[role="tab"]'));
  await act(async () => buttonByText(root, "Liens").click());
  await waitFor(
    () =>
      root.textContent?.includes("Même adresse · 12 rue des Lilas") === true,
  );
  expect(root.querySelector("a[href*='card=leo']")?.textContent).toContain(
    "Léo Martin",
  );
});

test("selecting a shared value in the cloud lists only its neighbors", async () => {
  vi.stubGlobal("fetch", async () => json(graph));
  const root = await show(<KnowledgePanel workspaceId="ws" />);
  await waitFor(
    () => root.querySelectorAll("button[aria-pressed]").length === 3,
  );
  const value = [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (b) => b.title === "12 rue des Lilas",
  );
  await act(async () => value?.click());
  expect(value?.getAttribute("aria-pressed")).toBe("true");
  expect(root.querySelector("ul")?.textContent).toContain("Léo Martin");
  expect(root.querySelector("ul")?.textContent).not.toContain("Devis");
});
