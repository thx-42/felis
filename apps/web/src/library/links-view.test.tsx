// @vitest-environment happy-dom
import type { Discovery, Knowledge } from "@felis/shared";
import { act } from "react";
import { expect, test, vi } from "vitest";
import {
  buttonByText,
  cleanBetweenTests,
  json,
  show,
  waitFor,
} from "./files-testing.tsx";

cleanBetweenTests();

import { LinksView } from "./links-view.tsx";

const link = { label: null, confirmed: true, sources: [], confidence: 100 };
const graph: Knowledge = {
  circles: [{ id: "home", name: "Foyer Martin" }],
  nodes: [
    {
      id: "leo",
      label: "Léo Martin",
      kind: "person",
      self: true,
      circleId: "home",
    },
    {
      id: "parents",
      label: "M. et Mme Martin",
      kind: "person",
      circleId: "home",
    },
    { id: "home", label: "12 rue des Lilas 77000", kind: "value" },
    { id: "documents/devis.pdf", label: "Devis toiture", kind: "file" },
    { id: "documents/bulletin.pdf", label: "Bulletin de notes", kind: "file" },
  ],
  edges: [
    {
      ...link,
      from: "leo",
      to: "home",
      kind: "address",
      evidence: "12 rue des Lilas",
    },
    {
      ...link,
      from: "parents",
      to: "home",
      kind: "address",
      evidence: "12 rue des Lilas",
    },
    {
      ...link,
      from: "documents/devis.pdf",
      to: "parents",
      kind: "party",
      label: "Client",
      evidence: "Devis",
    },
    {
      ...link,
      from: "documents/bulletin.pdf",
      to: "leo",
      kind: "party",
      evidence: "Bulletin",
    },
    {
      ...link,
      from: "documents/devis.pdf",
      to: "leo",
      kind: "relation",
      confirmed: false,
      confidence: 85,
      evidence: "Parent · M. et Mme Martin — même nom, même adresse",
    },
  ],
};
const question: Discovery = {
  kind: "question",
  questionId: "q1",
  cardId: "leo",
  name: "Léo Martin",
  path: "documents/devis.pdf",
  documentTitle: "Devis toiture",
  relation: "Parent",
  party: "M. et Mme Martin",
  evidence: "même adresse",
  confidence: 85,
};
const parents = {
  id: "parents",
  kind: "person",
  name: "M. et Mme Martin",
  circleId: "c",
  status: "provisional",
  memberId: null,
  originDocPath: null,
  createdByMemberId: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  facts: [
    {
      id: "f1",
      key: "Adresse",
      value: "12 rue des Lilas, 77000 Melun",
      source: "Devis",
      sourceDocPath: "documents/devis.pdf",
      confidence: 100,
      addedByMemberId: null,
      addedAt: "2026-12-01T00:00:00.000Z",
      confirmed: true,
    },
  ],
  notes: [],
  names: [],
  aliases: [],
  documents: [],
};

function stub(count = 1) {
  let pending = Array.from({ length: count }, (_, i) => ({
    ...question,
    questionId: `q${i + 1}`,
    documentTitle: `Source ${i + 1}`,
  }));
  const posts: { url: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      pending = pending.filter((q) => !url.includes(`/${q.questionId}/`));
      posts.push({ url, body: JSON.parse(String(init.body)) });
      return json({ id: "q1", cardId: "leo", answer: "yes" });
    }
    if (url.includes("/discoveries")) return json(pending);
    if (url.includes("/people-cards/parents")) return json(parents);
    return json(graph);
  });
  return posts;
}

const label = (root: HTMLElement, text: string) =>
  [...root.querySelectorAll("button[aria-pressed]")].find((b) =>
    b.textContent?.includes(text),
  );

test("the map names every point, groups the household and shows what to confirm", async () => {
  stub();
  const root = await show(<LinksView workspaceId="ws" />);
  await waitFor(() => !!label(root, "Bulletin de notes"));
  expect(root.textContent).toContain("Foyer · 12 rue des Lilas 77000");
  expect(root.textContent).toContain("Parent ? 85 %");
  await act(async () => buttonByText(root, "Fichiers").click());
  expect(label(root, "Bulletin de notes")).toBeUndefined();
  await act(async () => buttonByText(root, "Adresses, téléphones…").click());
  expect(root.textContent).not.toContain("Foyer · 12 rue des Lilas 77000");
});

test("choosing a person lights its links and opens its card on what it is linked to", async () => {
  stub();
  const root = await show(<LinksView workspaceId="ws" />);
  await waitFor(() => !!label(root, "M. et Mme Martin"));
  await act(async () =>
    (label(root, "M. et Mme Martin") as HTMLElement).click(),
  );
  await waitFor(
    () => root.textContent?.includes("12 rue des Lilas, 77000 Melun") === true,
  );
  const card = root.querySelector('section[aria-label="M. et Mme Martin"]');
  expect(card?.textContent).toContain("Foyer Martin, 3 liens");
  expect(card?.textContent).toContain("Devis toiture");
  expect(card?.textContent).not.toContain("Bulletin de notes");
  expect(label(root, "Bulletin de notes")?.className).toContain("m-off");
  expect(label(root, "Devis toiture")?.className).not.toContain("m-off");
});

test("the circles view gathers a circle's people in one named zone", async () => {
  stub();
  const root = await show(<LinksView workspaceId="ws" />);
  await waitFor(() => !!label(root, "Léo Martin"));
  await act(async () => buttonByText(root, "Cercles").click());
  await waitFor(() => root.textContent?.includes("Foyer Martin2") === true);
  expect(label(root, "12 rue des Lilas")).toBeUndefined();
});

test("one question at a time: an answer brings the next, and can be taken back", async () => {
  const posts = stub(4);
  const root = await show(<LinksView workspaceId="ws" />);
  const deck = () => root.querySelector("article")?.textContent ?? "";
  await waitFor(() => deck().includes("Source 1"));
  expect(deck()).toContain("M. et Mme Martin : Parent de Léo Martin ?");
  const press = (text: string) =>
    act(async () => buttonByText(root, text).click());
  await press("Oui");
  expect(deck()).toContain("Source 2");
  expect(root.textContent).toContain("1 / 3");
  await press("Annuler");
  expect(deck()).toContain("Source 1");
  expect(posts).toHaveLength(0);
  vi.useFakeTimers();
  try {
    await press("Oui");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5100);
    });
  } finally {
    vi.useRealTimers();
  }
  await waitFor(() => posts.length === 1);
  await waitFor(() => !root.textContent?.includes("Lien confirmé"));
  expect(deck()).toContain("Source 2");
  expect(posts[0]).toEqual({
    url: "/api/workspaces/ws/people-cards/questions/q1/answer",
    body: { answer: "yes" },
  });
});
