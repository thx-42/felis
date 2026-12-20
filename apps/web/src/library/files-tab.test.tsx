// @vitest-environment happy-dom
import type { DocumentDetail, DocumentSummary } from "@felis/shared";
import { act } from "react";
import { expect, test, vi } from "vitest";
import { FilesTab } from "./files-tab.tsx";
import {
  buttonByText,
  detail,
  json,
  show,
  summary,
  waitFor,
} from "./files-testing.tsx";

const quote: DocumentDetail = {
  ...detail,
  path: "documents/devis.pdf",
  name: "MK BAT DEVIS N°2026-68.pdf",
  title: "Devis salle de bains",
  type: "Devis",
  people: [{ cardId: "card-mk", name: "MK BAT", kind: "company" }],
  data: [
    {
      key: "Total TTC",
      value: "4 820 €",
      where: "p. 2",
      group: "Argent",
      highlight: true,
    },
    {
      key: "Numéro",
      value: "2026-68",
      where: "p. 1",
      group: "Le devis",
      highlight: false,
    },
  ],
  parties: [
    {
      name: "MK BAT",
      kind: "company",
      role: "Émetteur",
      about: "Entreprise du bâtiment",
      cardId: "card-mk",
    },
  ],
  notes: [
    {
      body: "Il manque la peinture.",
      by: "Merlin",
      at: "2026-12-20T10:00:00.000Z",
      agent: true,
    },
  ],
  next: {
    title: "Répondre à MK BAT",
    due: "2027-01-11",
    state: "task",
    question: null,
    cardId: "c1",
    followUpId: "f1",
  },
};

const msa: DocumentSummary = {
  ...summary,
  path: "documents/msa.pdf",
  name: "appel.pdf",
  title: "Cotisations MSA",
  people: [{ cardId: "card-msa", name: "MSA", kind: "company" }],
};

type Call = { method: string; path: string; body: unknown };

function stub(calls: Call[], documents: DocumentSummary[]) {
  let sheet = quote;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input, "http://felis.test");
      const method = init?.method ?? "GET";
      const body: unknown =
        typeof init?.body === "string" ? JSON.parse(init.body) : null;
      calls.push({ method, path: url.pathname, body });
      if (url.pathname.endsWith("/follow-ups")) return json([]);
      if (url.pathname.endsWith("/documents/title")) {
        sheet = { ...quote, title: "Devis MK BAT" };
        return json(sheet);
      }
      if (url.pathname.endsWith("/documents/one")) return json(sheet);
      const q = url.searchParams.get("q");
      return json({
        documents: q
          ? [{ ...quote, hit: { where: "data", snippet: "Total TTC 4 820 €" } }]
          : documents,
      });
    }),
  );
}

test("a person filter keeps that person's files, and clearing it brings the rest back", async () => {
  stub([], [quote, msa]);
  const root = await show(<FilesTab workspaceId="w1" file={undefined} />);
  await waitFor(() => root.textContent?.includes("Cotisations MSA") ?? false);
  expect(root.textContent).toContain("Devis salle de bains");
  await act(async () => buttonByText(root, "Personne").click());
  await waitFor(() => document.body.textContent?.includes("MK BAT1") ?? false);
  const option = [
    ...document.querySelectorAll<HTMLButtonElement>("button"),
  ].find((one) => one.textContent === "MK BAT1");
  await act(async () => option?.click());
  await waitFor(() => !(root.textContent?.includes("Cotisations MSA") ?? true));
  expect(root.textContent).toContain("1 résultat");
  await act(async () => buttonByText(root, "Tout effacer").click());
  await waitFor(() => root.textContent?.includes("Cotisations MSA") ?? false);
});

test("a search puts what the agent found first, with the searched word marked", async () => {
  stub([], [quote, msa]);
  const root = await show(<FilesTab workspaceId="w1" file={undefined} />);
  const search = root.querySelector<HTMLInputElement>('input[type="search"]');
  await act(async () => {
    if (!search) return;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    setter?.call(search, "820");
    search.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await waitFor(() => root.querySelector(".glow") !== null);
  expect(root.querySelector(".glow")?.textContent).toContain("Moka a trouvé");
  expect(root.querySelector(".glow mark")?.textContent).toBe("820");
});

test("the sheet shows its title, key figures by theme, each party's part and an agent's comment; renaming posts the title", async () => {
  const calls: Call[] = [];
  stub(calls, [quote]);
  const root = await show(
    <FilesTab workspaceId="w1" file="documents/devis.pdf" />,
  );
  await waitFor(
    () => root.textContent?.includes("Devis salle de bains") ?? false,
  );
  expect(root.querySelector(".glow")?.textContent).toContain("4 820 €");
  expect(root.textContent).toContain("Répondre à MK BAT");
  expect(root.textContent).toContain("Dans les tâches de Moka");
  const tab = async (name: string, shows: string) => {
    const button = [
      ...root.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    ].find((one) => one.textContent?.startsWith(name));
    await act(async () => button?.click());
    expect(root.querySelector('[role="tabpanel"]')?.textContent).toContain(
      shows,
    );
  };
  await tab("Infos lues", "Ce que Moka a lu dans le fichier");
  expect(root.textContent).toContain("Le devis");
  await tab("Personnes", "Émetteur");
  expect(root.textContent).toContain("Entreprise du bâtiment");
  await tab("Commentaires", "Il manque la peinture.");
  expect(root.querySelector(".av-cat svg")).not.toBeNull();
  await tab("Fichier", "MK BAT DEVIS N°2026-68.pdf");

  await act(async () =>
    root
      .querySelector<HTMLButtonElement>(
        'button[aria-label="Renommer la fiche"]',
      )
      ?.click(),
  );
  const input = root.querySelector<HTMLInputElement>(
    'input[aria-label="Renommer la fiche"]',
  );
  await act(async () => {
    if (!input) return;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    setter?.call(input, "Devis MK BAT");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => buttonByText(root, "Enregistrer").click());
  await waitFor(() => calls.some((one) => one.method === "POST"));
  expect(calls.find((one) => one.method === "POST")).toEqual({
    method: "POST",
    path: "/api/workspaces/w1/library/documents/title",
    body: { path: "documents/devis.pdf", title: "Devis MK BAT" },
  });
  await waitFor(() => root.querySelector("h1")?.textContent === "Devis MK BAT");
});
