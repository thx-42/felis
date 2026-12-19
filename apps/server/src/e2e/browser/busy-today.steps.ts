import { expect } from "vitest";
import {
  button,
  openAgentPage,
  openWorkspace,
  shot,
  write,
} from "./actions.ts";
import { openPixel } from "./memory.steps.ts";
import type { World } from "./world.ts";

export async function busyToday(world: World) {
  const { page, server, fake } = world;
  await page.goto(server.origin);
  await openWorkspace(page);
  await page.mouse.move(900, 400);
  await page
    .getByRole("link", { name: "général", exact: true })
    .first()
    .waitFor();
  await page.evaluate("document.activeViewTransition?.finished");
  await shot(page, "busy-rooms");
  for (const [index, question] of [
    "Quel budget par nuit pour les trois chambres ?",
    "Quand faut-il envoyer le programme du voyage à l’équipe ?",
  ].entries()) {
    if (index === 0) await openPixel(page, world);
    else {
      await page.goto(server.origin);
      await openAgentPage(page, "nuage");
      await button(page, "Envoyer un message").click();
      await page.waitForURL(/\/t\//);
    }
    fake.queue({
      chunks: [],
      tool: {
        name: "ask_user",
        input: {
          question,
          options:
            index === 0
              ? ["Moins de 120 €", "De 120 à 180 €", "Plus de 180 €"]
              : ["Ce soir", "Demain matin"],
        },
      },
    });
    await write(
      page,
      index === 0 ? "Vérifie les hôtels disponibles." : "Prépare le programme.",
    );
    await page.getByRole("heading", { name: question }).waitFor();
  }
  await page.goto(`${server.origin}/messages`);
  await page
    .getByRole("link", { name: /Aujourd’hui/ })
    .first()
    .click();
  await page.waitForURL("**/w/*/today");
  await page
    .getByText("Quel budget par nuit pour les trois chambres ?")
    .first()
    .waitFor();
  await page
    .getByText("Quand faut-il envoyer le programme du voyage à l’équipe ?")
    .first()
    .waitFor();
  await page.evaluate("document.fonts.ready");
  await shot(page, "busy-today");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, "phone-busy-today");
  expect(
    await page.evaluate<number>("document.documentElement.scrollWidth"),
  ).toBeLessThanOrEqual(390);
  await page.setViewportSize({ width: 1440, height: 900 });
}
