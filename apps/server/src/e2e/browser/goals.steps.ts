import { expect } from "vitest";
import { answered, button, sees, shot, write } from "./actions.ts";
import { openPixel } from "./memory.steps.ts";
import type { World } from "./world.ts";

const title = "Comparer trois hôtels";
/** Only in what an agent is sent while it works on a goal. */
const atWork = "Tu diriges ce goal";
const judging = "Tu vérifies un goal";

/**
 * Tranche 21: « /goal » in a conversation, launched from its card, a question
 * answered on its page, then checked and shown as reached on the board.
 */
export async function reachesAGoal(world: World): Promise<void> {
  const { page, fake } = world;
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
      tool: { name: "finish_goal", input: { report: "Les trois sont là." } },
    },
    { chunks: ["Rendu."], for: atWork },
    {
      chunks: [
        JSON.stringify({
          criteria: [1, 2].map((number) => ({
            number,
            met: true,
            reason: "vu",
          })),
        }),
      ],
      for: judging,
    },
  );
  await write(page, "/goal comparer trois hôtels à Séoul");
  await answered(page, "À toi de le lancer.");
  const card = page.getByRole("region", { name: "Goal", exact: true }).last();
  await card.getByText("Attend ton accord").waitFor();
  await card.getByText("Un prix pour chacun").waitFor();
  await button(card, "10").click();
  await card.getByRole("button", { name: "10", pressed: true }).waitFor();
  await shot(page, "59-goal-card");
  await button(card, "Lancer").click();
  await card.getByText("Besoin de toi").waitFor();
  await shot(page, "60-goal-card-asks");
  await card.getByRole("link", { name: "Ouvrir" }).click();

  const ask = page.getByRole("region", { name: "Pixel a besoin de toi" });
  await ask.getByText("Quel quartier ?").waitFor();
  await page.getByRole("tab", { name: new RegExp(title) }).waitFor();
  await shot(page, "61-goal-page-asks");
  await button(ask, "Hongdae").click();
  await sees(page, "Goal atteint en 2 tours");
  await sees(page, "Les trois sont là.");
  expect(await page.getByRole("img", { name: "Rempli" }).count()).toBe(2);
  await shot(page, "62-goal-page-done");

  await page.getByRole("link", { name: "Retour au tableau" }).click();
  const panel = page.getByRole("dialog", { name: "Détail de la carte" });
  await panel.getByText("Atteint", { exact: true }).waitFor();
  await panel.getByRole("button", { name: "En faire un nouveau goal" }).click();
  await page.getByRole("dialog", { name: "En faire un goal" }).waitFor();
  await shot(page, "63-goal-dialog");
  await button(page, "Annuler").click();
  await panel.getByRole("button", { name: "Fermer le détail" }).click();
  await shot(page, "64-goal-board");
}
