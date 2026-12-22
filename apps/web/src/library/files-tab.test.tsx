// @vitest-environment happy-dom
import type { DocumentDetail, DocumentSummary } from "@felis/shared";
import { act } from "react";
import { expect, test, vi } from "vitest";
import { FilesTab } from "./files-tab.tsx";
import {
  buttonByText,
  cleanBetweenTests,
  detail,
  json,
  pickInMenu,
  show,
  summary,
  waitFor,
} from "./files-testing.tsx";

cleanBetweenTests();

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
    state: "done",
    question: null,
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

async function typeInto(input: HTMLInputElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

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
  if (search === null) throw new Error("missing search field");
  await typeInto(search, "820");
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

  await pickInMenu(
    root.querySelector('button[aria-label="Actions sur Devis salle de bains"]'),
    "Renommer la fiche",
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

test("clearing a search that found nothing keeps the search field", async () => {
  const fetchMock = vi.fn(async (path: string) => {
    const url = new URL(path, "http://felis.test");
    if (url.pathname.endsWith("/documents/one")) return json(detail);
    return json({ documents: url.searchParams.has("q") ? [] : [summary] });
  });
  vi.stubGlobal("fetch", fetchMock);
  const root = await show(<FilesTab workspaceId="w1" file={undefined} />);
  const field = () => root.querySelector<HTMLInputElement>('[type="search"]');
  const search = field();
  if (search === null) throw new Error("missing search field");
  await typeInto(search, "zzz");
  await waitFor(() => !root.textContent?.includes("facture.txt"));
  await typeInto(search, "");
  expect(field()).toBe(search);
  await waitFor(() => root.textContent?.includes("facture.txt") ?? false);
  expect(field()).toBe(search);
});

test("one kind of file filters the list, whatever its case, and the rest comes by fifty", async () => {
  const documents = Array.from({ length: 60 }, (_, index) => ({
    ...summary,
    path: `documents/${index}.txt`,
    name: `${index}.txt`,
    type: ["Facture", "facture"][index] ?? "Contrat",
  }));
  stub([], documents);
  const root = await show(<FilesTab workspaceId="w1" file={undefined} />);
  await waitFor(() => root.querySelectorAll("li").length === 50);
  await act(async () =>
    buttonByText(root, "Afficher plus (10 restants)").click(),
  );
  expect(root.querySelectorAll("li")).toHaveLength(60);
  await act(async () => buttonByText(root, "Type").click());
  await act(async () => buttonByText(document.body, "Facture2").click());
  await waitFor(() => root.querySelectorAll("li").length === 2);
});
