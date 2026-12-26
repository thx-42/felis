// @vitest-environment happy-dom
import type { DocumentRemoval, TrashedDocument } from "@felis/shared";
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

const actions = 'button[aria-label="Actions sur facture.txt"]';

const removal: DocumentRemoval = {
  allowed: true,
  facts: [{ card: "Alice", key: "IBAN" }],
  reminders: [{ title: "Payer EDF", start: "2099-01-14T08:00:00.000Z" }],
};

const gone: TrashedDocument = {
  id: "t1",
  name: "facture.txt",
  title: null,
  deletedBy: "Teo",
  deletedAt: "2026-12-22T10:00:00.000Z",
  expiresAt: "2027-01-21T10:00:00.000Z",
};

/** A server holding one file, which deleting moves to the trash and back. */
function stub(preview: DocumentRemoval) {
  const calls: string[] = [];
  let trashed = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input, "http://felis.test");
      const method = init?.method ?? "GET";
      calls.push(`${method} ${url.pathname}${url.search}`);
      if (url.pathname.endsWith("/follow-ups")) return json([]);
      if (url.pathname.endsWith("/documents/removal")) return json(preview);
      if (url.pathname.endsWith("/restore")) {
        trashed = false;
        return json({ path: detail.path });
      }
      if (url.pathname.endsWith("/trash"))
        return json({ items: trashed ? [gone] : [] });
      if (url.pathname.endsWith("/documents/one")) {
        if (method !== "DELETE") return json(detail);
        trashed = true;
        return json({ trashId: gone.id });
      }
      return json({ documents: trashed ? [] : [summary] });
    }),
  );
  return calls;
}

const text = () => document.body.textContent ?? "";

async function askToDelete(root: HTMLElement) {
  await waitFor(() => root.querySelector(actions) !== null);
  await pickInMenu(root.querySelector(actions), "Supprimer…");
}

test("deleting says what goes, then « Annuler » brings the file back", async () => {
  const calls = stub(removal);
  const root = await show(<FilesTab workspaceId="w1" file={undefined} />);
  await askToDelete(root);
  await waitFor(() => text().includes("Payer EDF"));
  expect(text()).toContain("Sur la fiche « Alice »");
  expect(text()).toContain("IBAN");
  await act(async () => buttonByText(document.body, "Supprimer").click());
  await waitFor(() => text().includes("Document mis à la corbeille"));
  expect(calls).toContain(
    "DELETE /api/workspaces/w1/library/documents/one?path=documents%2Ffacture.txt&reminders=1",
  );
  await waitFor(() => text().includes("Dépose tes fichiers ici"));
  await act(async () => buttonByText(document.body, "Annuler").click());
  await waitFor(() => root.querySelector(actions) !== null);
  expect(calls).toContain(
    "POST /api/workspaces/w1/library/documents/trash/t1/restore",
  );
});

test("someone who may not delete is told why and cannot", async () => {
  stub({ allowed: false, facts: [], reminders: [] });
  const root = await show(<FilesTab workspaceId="w1" file={undefined} />);
  await askToDelete(root);
  await waitFor(() => text().includes("Seule la personne qui l’a ajouté"));
  expect(buttonByText(document.body, "Supprimer").disabled).toBe(true);
});

test("the trash lists a deleted file and restores it", async () => {
  const calls = stub({ ...removal, reminders: [] });
  const root = await show(<FilesTab workspaceId="w1" file={undefined} />);
  await askToDelete(root);
  await waitFor(() => text().includes("Sur la fiche"));
  await act(async () => buttonByText(document.body, "Supprimer").click());
  await waitFor(() => text().includes("Document mis à la corbeille"));
  // Under a library emptied by the deletion, the way back stays in sight.
  const door = () =>
    [...root.querySelectorAll("button")].find(
      (one) => one.textContent === "Corbeille",
    );
  await waitFor(() => door() !== undefined);
  await act(async () => door()?.click());
  await waitFor(() => text().includes("Supprimé par Teo"));
  await act(async () => buttonByText(root, "Restaurer").click());
  await waitFor(() => text().includes("La corbeille est vide"));
  expect(calls).toContain(
    "POST /api/workspaces/w1/library/documents/trash/t1/restore",
  );
});
