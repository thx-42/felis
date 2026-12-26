// @vitest-environment happy-dom
import { act } from "react";
import { expect, test, vi } from "vitest";
import { undoDelay } from "../people/undoable.tsx";
import { DossiersTab } from "./dossiers-tab.tsx";
import { button, fill, money, stub } from "./dossiers-testing.ts";
import { cleanBetweenTests, show, waitFor } from "./files-testing.tsx";

cleanBetweenTests();

const dossier = (root: HTMLElement, name: string) =>
  root.querySelector(`section[aria-label="Dossier ${name}"]`);

/** Opens the step of the first folder dated from its quote. */
async function openQuote(root: HTMLElement) {
  await waitFor(() => root.querySelector("ol button") !== null);
  await act(async () =>
    root.querySelector<HTMLButtonElement>("ol button")?.click(),
  );
}

test("shows the first dossier's steps, their proof, source labels, balances, metrics and anomalies", async () => {
  stub(false);
  const root = await show(<DossiersTab workspaceId="ws" />);
  await openQuote(root);
  expect(root.textContent).toContain(money(500000));
  expect(root.textContent).toContain("Devis du 01/03/2021");
  expect(root.textContent).toContain("Source importée · facture.pdf");
  const links = [...root.querySelectorAll("a")];
  expect(
    links.some((link) =>
      link.getAttribute("href")?.includes("documents%2Fdevis.pdf"),
    ),
  ).toBe(true);
  expect(
    links.some((link) => link.getAttribute("href")?.includes("sources")),
  ).toBe(false);
  expect(root.textContent).toContain("Métriques mensuelles");
  expect(root.textContent).toContain("mars 2026");
  expect(root.textContent).toContain("6 j");
  expect(root.textContent).toContain("Réception non prouvée");
});

test("filters dossiers by text and marks the ones to check", async () => {
  stub(false);
  const root = await show(<DossiersTab workspaceId="ws" />);
  await waitFor(() => dossier(root, "MK BAT · DEV-2021-42") !== null);
  expect(dossier(root, "MK BAT · DEV-2021-42")?.textContent).toContain(
    "À vérifier",
  );
  expect(dossier(root, "EDF · FACT-9")?.textContent).not.toContain(
    "À vérifier",
  );
  const filter = root.querySelector<HTMLInputElement>('input[type="search"]');
  if (!filter) throw new Error("missing search field");
  await fill(filter, "EDF");
  await waitFor(() => dossier(root, "MK BAT · DEV-2021-42") === null);
  expect(dossier(root, "EDF · FACT-9")?.textContent).toContain(money(8000));
});

test("a manager confirms or rejects an event through PUT", async () => {
  const calls = stub(true);
  const root = await show(<DossiersTab workspaceId="ws" />);
  const control = (answer: string) =>
    root.querySelector<HTMLButtonElement>(`button[aria-label$=": ${answer}"]`);
  await openQuote(root);
  const click = async (answer: string) => {
    vi.useFakeTimers();
    try {
      await act(async () => control(answer)?.click());

      await act(async () =>
        vi.advanceTimersByTimeAsync(undoDelay).then(() => undefined),
      );
    } finally {
      vi.useRealTimers();
    }
  };
  await act(async () => control("faux")?.click());
  await act(async () => button(root, "Annuler")?.click());
  expect(calls.some((c) => c.method === "PUT")).toBe(false);
  await click("vrai");
  await waitFor(
    () => calls.filter((call) => call.method === "PUT").length === 1,
  );
  expect(calls.find((call) => call.method === "PUT")).toEqual({
    method: "PUT",
    url: "/api/workspaces/ws/library/dossiers/e1",
    body: { decision: "confirm" },
  });
  await click("faux");
  await waitFor(
    () => calls.filter((call) => call.method === "PUT").length === 2,
  );
  expect(calls.filter((call) => call.method === "PUT")[1]).toEqual({
    method: "PUT",
    url: "/api/workspaces/ws/library/dossiers/e1",
    body: { decision: "reject" },
  });
});

test("a manager corrects an event's date and amount, refusing invalid input", async () => {
  const calls = stub(true);
  const root = await show(<DossiersTab workspaceId="ws" />);
  await openQuote(root);
  await waitFor(() => button(root, "Corriger") !== undefined);
  await act(async () => button(root, "Corriger")?.click());
  const date = root.querySelector<HTMLInputElement>("#correction-date-e1");
  const amount = root.querySelector<HTMLInputElement>("#correction-amount-e1");
  expect(date?.value).toBe("2021-03-01");
  expect(amount?.value).toBe("10000.00");
  if (!date || !amount) return;
  await fill(amount, "abc");
  await act(async () =>
    root
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );
  await waitFor(
    () =>
      root.textContent?.includes("Vérifie la date, le montant et la devise.") ??
      false,
  );
  expect(calls.some((call) => call.method === "PUT")).toBe(false);
  await fill(date, "2021-03-05");
  await fill(amount, "12000,50");
  await act(async () =>
    root
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );
  await waitFor(
    () => calls.filter((call) => call.method === "PUT").length === 1,
  );
  expect(calls.find((call) => call.method === "PUT")).toEqual({
    method: "PUT",
    url: "/api/workspaces/ws/library/dossiers/e1",
    body: {
      decision: "correct",
      event: {
        kind: "quote",
        date: "2021-03-05",
        issuer: "MK BAT",
        reference: "DEV-2021-42",
        amountMinor: 1200050,
        currency: "EUR",
        evidence: "Devis du 01/03/2021 MK BAT DEV-2021-42 total 10 000,00 EUR",
        confidence: 90,
      },
    },
  });
});

test("a member without the workspace right sees no review actions", async () => {
  const calls = stub(false);
  const root = await show(<DossiersTab workspaceId="ws" />);
  await waitFor(() => root.textContent?.includes("À vérifier") ?? false);
  await waitFor(() => calls.some((call) => call.url.endsWith("/roles")));
  await act(async () => undefined);
  expect(
    root.querySelector(
      'button[aria-label$=": vrai"],button[aria-label$=": faux"]',
    ),
  ).toBeNull();
  expect(button(root, "Corriger")).toBeUndefined();
});
