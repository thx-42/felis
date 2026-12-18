import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "vitest";
import {
  answered,
  button,
  closeSettings,
  openAgentPage,
  openWorkspaceSettings,
  picks,
  saveChanges,
  sees,
  shot,
  write,
} from "./actions.ts";
import type { World } from "./world.ts";

/** Slice 3, journey 1: ChatGPT connected with a code, quotas shown. */
export async function connectsChatgpt(world: World): Promise<void> {
  const { page } = world;
  // Providers open on their usage; accounts are added from their own tab.
  await openWorkspaceSettings(world, "Fournisseurs", "Consommation");
  await page.getByRole("link", { name: "Comptes", exact: true }).click();
  await page.getByRole("button", { name: /^Codex/ }).click();
  await button(page, "Se connecter").click();
  await sees(page, "K7QF-2M9D");
  await shot(page, "t3-01-code");
  await sees(page, "62 %");
  await sees(page, /teo@example\.test/);
  await shot(page, "t3-02-connected");
  await closeSettings(page);
}

/** Slice 3, journeys 3 and 4: an agent moves to ChatGPT and answers through Codex. */
export async function answersOnChatgpt(world: World): Promise<void> {
  const { page } = world;
  const folder = join(world.dataDir, "subscriptions");
  const [providerId] = await readdir(folder);
  expect(providerId).toBeDefined();
  await writeFile(
    join(folder, providerId ?? "", "codex", "fake-script.json"),
    JSON.stringify([{ say: "Codex répond." }]),
  );
  await openAgentPage(page, "minou");
  await page
    .getByRole("link", { name: /^Modèle/ })
    .first()
    .click();
  await picks(page, "Fournisseur", /codex/i);
  await picks(page, "Modèle", /gpt-6\.2.sol/i);
  await shot(page, "t3-03-model");
  await saveChanges(page);
  await button(page, "Envoyer un message").click();
  await page.waitForURL(/\/t\//);
  await write(page, "Bonjour Codex");
  await answered(page, "Codex répond.");
  // Its profile beside the conversation: the provider by the model.
  await button(page, "Agents").click();
  await page
    .getByRole("complementary", { name: "Agents" })
    .getByText("via")
    .waitFor();
  await shot(page, "t3-04-agent-profile");
  await button(page, "Agents").click();
}

/** Tranche 29: what the providers were used for, ranked, after the answers above. */
export async function showsTheUsage(world: World): Promise<void> {
  const { page } = world;
  await openWorkspaceSettings(world, "Fournisseurs", "Consommation");
  await sees(page, "Modèles les plus utilisés");
  await sees(page, "Par agent");
  await page.locator("canvas").first().waitFor();
  await shot(page, "t29-01-usage");
  const desktop = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, "t29-02-usage-phone");
  if (desktop) await page.setViewportSize(desktop);
  await closeSettings(page);
}
