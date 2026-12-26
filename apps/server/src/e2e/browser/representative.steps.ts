import { join } from "node:path";
import { desc, eq } from "drizzle-orm";
import { expect } from "vitest";
import { openDatabase } from "../../db/database.ts";
import { newId } from "../../db/id.ts";
import {
  channel,
  message,
  representative,
  representativeItem,
  representativePlace,
  thread,
  workspace,
} from "../../db/schema.ts";
import { button, conversation, openSpaces, shot } from "./actions.ts";
import type { World } from "./world.ts";

/** What its first reading of the workspace would leave: one waits, one is told. */
function seedsAReport(world: World): void {
  const { db, close } = openDatabase(join(world.dataDir, "felis.db"));
  try {
    const chosen = db.select().from(representative).get();
    const said = db
      .select({ id: message.id, threadId: thread.id, in: workspace.id })
      .from(message)
      .innerJoin(thread, eq(thread.id, message.threadId))
      .innerJoin(channel, eq(channel.id, thread.channelId))
      .innerJoin(workspace, eq(workspace.id, channel.workspaceId))
      .where(eq(workspace.name, "Atelier"))
      .orderBy(desc(message.id))
      .limit(2)
      .all();
    expect(said).toHaveLength(2);
    db.update(representativePlace).set({ readAt: new Date() }).run();
    for (const [index, one] of said.entries()) {
      db.insert(representativeItem)
        .values({
          id: newId(),
          userId: chosen?.userId ?? "",
          workspaceId: one.in,
          threadId: one.threadId,
          messageId: one.id,
          text:
            index === 0
              ? "Karim demande si la cuisine Martin peut être livrée lundi 23."
              : "Le devis Martin est accepté, l’acompte est arrivé.",
          status: index === 0 ? "asks" : "news",
          reply: index === 0 ? "Oui, lundi 23 au matin me va." : null,
          createdAt: new Date(),
        })
        .run();
    }
  } finally {
    close();
  }
}

async function bothSizes(world: World, name: string): Promise<void> {
  const { page } = world;
  await shot(page, name);
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, `phone-${name}`);
  expect(
    await page.evaluate<number>("document.documentElement.scrollWidth"),
  ).toBeLessThanOrEqual(390);
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function opensHomeToday({ page, server }: World): Promise<void> {
  await page.goto(server.origin);
  const sheet = await openSpaces(page);
  await sheet.getByRole("button", { name: /^Mon espace/ }).click();
  await page.getByRole("button", { name: /^Espace Mon espace/ }).waitFor();
  await page
    .getByRole("link", { name: /Aujourd’hui/ })
    .first()
    .click();
}

/** Chosen from Today, set space by space; its reply is read, then sent. */
export async function isRepresented(world: World): Promise<void> {
  const { page } = world;
  await opensHomeToday(world);
  await page.getByText("Minou peut te représenter").waitFor();
  await bothSizes(world, "represent-invite");
  await page.getByRole("link", { name: "Choisir", exact: true }).click();

  await page.getByRole("switch", { name: "Minou te représente" }).click();
  const atelier = page.getByRole("group", {
    name: "Ce qu’il fait dans Atelier",
  });
  await button(atelier, "Prépare").click();
  await page
    .getByText("Il écrit tes réponses. Tu relis, tu envoies.")
    .waitFor();
  await bothSizes(world, "represent-settings");
  // Saying yes for its owner is off until they turn it on.
  const accepts = page.getByRole("switch", {
    name: "Accepter qu’un agent écrive un fichier",
  });
  expect(await accepts.isChecked()).toBe(false);
  await accepts.click();
  await expect.poll(() => accepts.isChecked()).toBe(true);
  await bothSizes(world, "represent-also");

  seedsAReport(world);
  await opensHomeToday(world);
  const report = page.getByRole("region", { name: "Le rapport de Minou" });
  // Its home's Today carries the report.
  await report.getByText("Une seule chose t’attend dans Atelier.").waitFor();
  await bothSizes(world, "represent-report");
  await report.getByLabel("La réponse préparée").fill("Oui, lundi vers 10 h.");
  await button(report, "Envoyer").click();
  await report.getByText("pour toi", { exact: true }).waitFor();
  await report.getByRole("link", { name: /Oui, lundi vers 10 h/ }).click();
  await conversation(page).getByText("Minou, pour Teo").waitFor();
  await shot(page, "represent-signed");
}
