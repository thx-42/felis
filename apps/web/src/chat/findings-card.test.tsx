// @vitest-environment happy-dom
import type { FindingsCard } from "@felis/shared";
import { act } from "react";
import { expect, test, vi } from "vitest";
import {
  cleanBetweenTests,
  json,
  show,
  waitFor,
} from "../library/files-testing.tsx";

cleanBetweenTests();

import { FindingsCardView } from "./findings-card.tsx";

const item = {
  cardId: "parents",
  name: "M. et Mme Martin",
  confidence: 85,
  path: "documents/devis.pdf",
  documentTitle: "Devis toiture",
  status: "pending" as const,
};
const card: FindingsCard = {
  kind: "findings",
  items: [
    { ...item, kind: "fact", id: "f1", key: "Lien avec Léo", value: "Parents" },
    {
      ...item,
      kind: "question",
      id: "q1",
      key: "Propriétaires ?",
      value: "12 rue des Lilas",
    },
  ],
};

const button = (root: HTMLElement, label: string) =>
  root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

test("a choice waits five seconds and can be undone before it is sent", async () => {
  const posts: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") posts.push(url);
    return init?.method === "POST"
      ? new Response(null, { status: 204 })
      : json({});
  });
  const root = await show(
    <FindingsCardView
      card={card}
      workspaceId="ws"
      onApplied={() => undefined}
    />,
  );
  await waitFor(
    () => !!button(root, "M. et Mme Martin · Lien avec Léo : vrai"),
  );
  vi.useFakeTimers();
  try {
    await act(async () =>
      button(root, "M. et Mme Martin · Lien avec Léo : vrai")?.click(),
    );
    const undo = [...root.querySelectorAll("button")].find(
      (b) => b.textContent === "Annuler",
    );
    await act(async () => undo?.click());
    await act(async () => vi.advanceTimersByTime(6_000));
    expect(posts).toEqual([]);
    await act(async () =>
      button(root, "M. et Mme Martin · Lien avec Léo : faux")?.click(),
    );
    await act(async () => vi.advanceTimersByTime(6_000));
  } finally {
    vi.useRealTimers();
  }
  await waitFor(() => posts.length === 1);
  expect(posts[0]).toBe(
    "/api/workspaces/ws/people-cards/parents/facts/f1/reject",
  );
  await waitFor(() => root.textContent?.includes("Faux · retiré") === true);
  expect(root.textContent).toContain("À vérifier · 1 sur 2");
});
