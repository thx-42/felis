import type { Page } from "playwright";
import { expect } from "vitest";
import {
  answered,
  button,
  openPrivateTalk,
  openWorkspace,
  sees,
  shot,
  write,
} from "./actions.ts";
import type { World } from "./world.ts";

export async function openPixel(page: Page, world: World): Promise<void> {
  await page.goto(world.server.origin);
  await openPrivateTalk(page, "Pixel");
}

/** Tranche 6, 1-3: Pixel remembers, the line shows, the Memory tab holds it. */
export async function remembers(world: World): Promise<void> {
  const { page, fake } = world;
  await openPixel(page, world);
  fake.queue(
    {
      chunks: [],
      tool: {
        name: "remember",
        input: {
          text: "Théo préfère les réponses courtes.",
          scope: "shared",
          type: "permanent",
        },
      },
    },
    { chunks: ["C'est noté."] },
  );
  await write(page, "Retiens que je préfère les réponses courtes.");
  await answered(page, "C'est noté.");
  await sees(page, "Mémoire ajoutée : Théo préfère les réponses courtes.");
  await shot(page, "70-memory-line");
  await openWorkspace(page);
  await page.getByRole("link", { name: "Fichiers", exact: true }).click();
  await page.getByRole("tab", { name: "Mémoire", exact: true }).click();
  await page.getByText("Théo préfère les réponses courtes.").first().waitFor();
  await sees(page, "Souvenirs sous ses yeux");
  await shot(page, "71-memory-tab");
  await button(page, "Ajouter un souvenir").click();
  await page
    .getByLabel("Souvenir", { exact: true })
    .fill("Théo habite à Lyon.");
  await button(page, "Enregistrer").click();
  await page.getByText("Théo habite à Lyon.").first().waitFor();
}

/** Tranche 6, 5-6: Pixel writes a linked note; Teo reads, follows and edits it. */
export async function keepsNotes(world: World): Promise<void> {
  const { page, fake } = world;
  await openPixel(page, world);
  fake.queue(
    {
      chunks: [],
      tool: {
        name: "write_note",
        input: {
          path: "Voyages/Thaïlande",
          content: "Arrivée à [[Bangkok]] vendredi.",
        },
      },
    },
    { chunks: ["La fiche est prête."] },
  );
  await write(page, "Fais une fiche sur la Thaïlande.");
  await answered(page, "La fiche est prête.");
  await sees(page, "Note écrite : Voyages/Thaïlande");
  await openWorkspace(page);
  await page.getByRole("link", { name: "Fichiers", exact: true }).click();
  await page.getByRole("tab", { name: "Notes", exact: true }).click();
  await page.getByText("Thaïlande", { exact: true }).first().click();
  await page.getByRole("link", { name: "Bangkok" }).first().waitFor();
  await page
    .getByRole("button", { name: /@pixel/i })
    .first()
    .waitFor();
  await shot(page, "72-library-note");

  // A new note: its name and folder in a popup, then the Markdown tool.
  await page.getByRole("main").getByText("Notes", { exact: true }).click();
  await button(page, "Nouvelle note").click();
  await page.getByLabel("Nom", { exact: true }).fill("Bagages");
  await page.getByLabel("Dossier (facultatif)").fill("Voyages");
  await page
    .getByRole("dialog", { name: "Nouvelle note" })
    .getByRole("button", { name: "Créer", exact: true })
    .click();
  const body = page.getByRole("textbox", { name: "Contenu de la note" });
  await body.fill("passeport");
  await body.selectText();
  await button(page, "Gras").click();
  await expect.poll(() => body.inputValue()).toBe("**passeport**");
  await page
    .getByRole("region", { name: "Contenu de la note" })
    .getByText("passeport")
    .waitFor();
  await shot(page, "73-markdown-editor");
  await button(page, "Enregistrer").click();
  await button(page, "Modifier").waitFor();
}
