import { expect } from "vitest";
import { answered, button, gone, sees, shot, write } from "./actions.ts";
import { openPixel } from "./memory.steps.ts";
import type { World } from "./world.ts";

const report = [
  "À Hongdae, le Jardin offre le meilleur compromis entre calme et proximité du métro.",
  "- Jardin · 105 € par nuit",
  "- Atelier · 92 € par nuit",
  "- Rivière · 128 € par nuit",
  "",
  "[Comparatif des hôtels](https://example.test/hongdae)",
].join("\n");
const title = "Comparer trois hôtels";
/** Only in what an agent is sent while it works on a goal. */
const atWork = "Tu diriges ce goal";
const judging = "Tu vérifies un goal";

/** The check finds every criterion met. */
const verdict = (count: number) =>
  JSON.stringify({
    criteria: Array.from({ length: count }, (_, index) => ({
      number: index + 1,
      met: true,
      reason: "vu",
    })),
  });

/**
 * Tranche 21: « /goal » in a conversation, launched from its card, a question
 * answered on its page, then checked and shown among the goals that are over.
 */
export async function reachesAGoal(world: World): Promise<void> {
  const { page, fake, server } = world;
  await openPixel(page, world);
  fake.queue(
    {
      chunks: [],
      for: "/goal",
      tool: {
        name: "set_goal",
        input: {
          title,
          objective: "Trois hôtels à Séoul, comparés.",
          criteria: ["Trois hôtels", "Un prix pour chacun"],
        },
      },
    },
    { chunks: ["À toi de le lancer."], for: "/goal" },
    {
      chunks: [],
      for: atWork,
      tool: {
        name: "ask_user",
        input: { question: "Quel quartier ?", options: ["Hongdae", "Jongno"] },
      },
    },
    { chunks: ["Je cherche à Hongdae."], for: atWork },
    {
      chunks: [],
      for: atWork,
      tool: { name: "finish_goal", input: { report } },
    },
    { chunks: ["Rendu."], for: atWork },
    {
      chunks: [verdict(2)],
      for: judging,
    },
  );
  await write(page, "/goal comparer trois hôtels à Séoul");
  await answered(page, "À toi de le lancer.");
  const card = page
    .getByRole("region", { name: "Objectif", exact: true })
    .last();
  await card.getByText("Attend ton accord").waitFor();
  await card.getByText("Un prix pour chacun").waitFor();
  await givesTenTurns(card);
  await shot(page, "59-goal-card");
  await button(card, "Lancer").click();
  await card.getByText("Besoin de toi").waitFor();
  await shot(page, "60-goal-card-asks");
  await card.getByRole("link", { name: "Ouvrir" }).waitFor();

  // The sidebar counts it, and the Goals page puts it first.
  await page.goto(server.origin);
  await page
    .getByRole("link", { name: /^Tâches.*1 objectif a besoin/ })
    .click();
  const needs = page.getByRole("region", { name: "Besoin de toi" });
  await needs.getByText("Quel quartier ?").waitFor();
  await shot(page, "61-goals-needs");
  await needs.getByRole("link", { name: title }).click();
  const ask = page.getByRole("region", { name: "Pixel a besoin de toi" });
  await ask.getByText("Quel quartier ?").waitFor();
  await page.getByRole("tab", { name: new RegExp(title) }).waitFor();
  await shot(page, "62-goal-page-asks");
  await button(ask, "Hongdae").click();
  await sees(page, "Objectif atteint en 2 tours");
  await sees(page, "Jardin · 105 € par nuit");
  expect(await page.getByRole("img", { name: "Rempli" }).count()).toBe(2);
  expect(
    await page.getByRole("link", { name: "Comparatif des hôtels" }).count(),
  ).toBe(1);
  await shot(page, "63-goal-page-done");

  await checkCompletedGoal(page);
}

/** « 40 tours », in the goal's sentence, opens the other choices. */
async function givesTenTurns(card: Parameters<typeof button>[0]) {
  await button(card, "40 tours").click();
  await button(card, "10").click();
  await button(card, "10 tours").waitFor();
}

async function checkCompletedGoal(page: World["page"]) {
  await page.getByRole("link", { name: "Retour aux objectifs" }).click();
  const ended = page.getByRole("region", { name: "Terminés" });
  await ended.getByRole("link", { name: title }).waitFor();
  await button(page, "Nouvel objectif").click();
  await page.getByRole("dialog", { name: "Nouvel objectif" }).waitFor();
  await shot(page, "64-goal-dialog");
  await page
    .getByRole("dialog", { name: "Nouvel objectif" })
    .getByRole("button", { name: "Fermer" })
    .click();
}

/** A card made a goal leaves the to-do for the Goals page (D-233). */
export async function makesACardAGoal(world: World): Promise<void> {
  const { page, fake } = world;
  fake.queue(
    {
      chunks: [],
      for: atWork,
      tool: { name: "finish_goal", input: { report: "C’est réservé." } },
    },
    { chunks: ["Rendu."], for: atWork },
    { chunks: [verdict(1)], for: judging },
  );
  await page.getByRole("tab", { name: "À faire", exact: true }).click();
  const tile = button(page, "Ouvrir la carte « Préparer le TDAC »");
  await tile.click();
  await button(page, "En faire un objectif").click();
  const dialog = page.getByRole("dialog", { name: "En faire un objectif" });
  await dialog.getByLabel("Critère 1", { exact: true }).fill("Le vol est pris");
  await shot(page, "65-card-to-goal");
  await button(dialog, "Lancer").click();
  await sees(page, "Passé dans les objectifs");
  await gone(tile);
  await shot(page, "66-todo-without-it");
  await page.getByRole("link", { name: "Voir", exact: true }).click();
  const ended = page.getByRole("region", { name: "Terminés" });
  await ended.getByRole("link", { name: "Préparer le TDAC" }).waitFor();
  await shot(page, "67-goals-ended");
}
