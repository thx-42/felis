import type { Page } from "playwright";
import { expect, test } from "vitest";
import {
  answered,
  button,
  gone,
  openAgentPage,
  openAgentsSpace,
  openWorkspace,
  picks,
  sees,
  shot,
} from "./actions.ts";
import type { World } from "./world.ts";

const hello = "Je te suivrai partout.";

/** From its card to its settings: its tools may follow it to « Bureau ». */
async function allowsItHere(page: Page): Promise<void> {
  const workspace = page.url();
  const card = () => page.getByRole("dialog", { name: /Nouvel agent/ });
  await card().getByRole("link", { name: "Les autoriser" }).click();
  const field = page.getByRole("button", { name: /^Où il peut utiliser/ });
  await field.click();
  const saved = page.waitForResponse((answer) =>
    answer.url().endsWith("/works-in"),
  );
  await page.getByRole("menuitemcheckbox", { name: "Bureau" }).click();
  expect((await saved).status()).toBe(204);
  await shot(page, "t9-personal-works-in");
  await page.keyboard.press("Escape");
  await page.goto(workspace);
  await opensItsCard(page);
  await gone(card().getByText(/^Ici, il discute sans ses outils/));
}

/** Its row in the member list, beside the conversation. */
async function opensItsCard(page: Page): Promise<void> {
  const row = page.getByRole("button", { name: /Nouvel agent.+agent/i });
  // The members show beside the conversation, chosen at the top right; the
  // choice is remembered, and a second click would hide them.
  const shown = await row
    .first()
    .waitFor({ timeout: 3000 })
    .then(() => true)
    .catch(() => false);
  if (!shown)
    await page.getByRole("button", { name: "Agents", exact: true }).click();
  await row.first().click();
}

/** A personal agent born here visits another workspace. */
async function takesAPersonalAgentAlong(world: World): Promise<void> {
  const { page, fake } = world;
  const { origin } = world.server;
  await page.goto(origin);
  await openWorkspace(page);
  await page.waitForURL(/\/w\//);
  const home = new URL(page.url()).pathname.split("/")[2] ?? "";
  await page.goto(`${origin}/welcome/${home}/agent`);
  await page.getByRole("radio", { name: /^Personnel/ }).check();
  await picks(page, "Fournisseur");
  await picks(page, "Modèle", /demo/i);
  await shot(page, "t9-personal-choice");
  fake.queue({ chunks: [hello] });
  await button(page, "Faire sa connaissance").click();
  await sees(page, hello);

  await page.goto(`${origin}/w/${home}`);
  await button(page, "Nouveau workspace").click();
  const dialog = page.getByRole("dialog", { name: "Nouveau workspace" });
  await dialog.getByLabel("Nom du workspace").fill("Bureau");
  await shot(page, "t9-new-workspace");
  await dialog.getByRole("button", { name: "Créer" }).click();
  await page.waitForURL(/\/welcome\/[^/]+\/providers/);
  const other = new URL(page.url()).pathname.split("/")[2] ?? "";
  await page.goto(`${origin}/w/${other}`);
  await opensItsCard(page);
  const card = page.getByRole("dialog", { name: /Nouvel agent/ });
  await card.getByText("Personnel", { exact: true }).waitFor();
  await card.getByText(/^Ici, il discute sans ses outils/).waitFor();
  await shot(page, "t9-personal-visiting");
  await allowsItHere(page);
  await card.getByRole("button", { name: "Envoyer un message" }).click();
  await page.waitForURL(new RegExp(`/w/${home}/t/`));
  await answered(page, hello);
  expect(page.url()).toContain(home);
}

/** A creation opened over the workspace, then given up without a trace. */
async function givesUpACreation(world: World): Promise<void> {
  const { page, fake } = world;
  await page.goto(world.server.origin);
  await openWorkspace(page);
  await page.waitForURL(/\/w\//);
  await button(page, "Créer").click();
  await page.getByRole("menuitem", { name: "Nouvel agent" }).click();
  const popup = page.getByRole("dialog", { name: "Un nouvel agent" });
  await picks(popup, "Fournisseur");
  await picks(popup, "Modèle", /demo/i);
  await shot(page, "t9-new-agent");
  fake.queue({ chunks: ["Miaou, qui suis-je ?"] });
  await popup.getByRole("button", { name: "Faire sa connaissance" }).click();
  await popup.getByText("Miaou, qui suis-je ?").waitFor();
  await shot(page, "t9-new-agent-birth");
  await popup.getByRole("button", { name: "Annuler la création" }).click();
  await popup.getByRole("button", { name: "Effacer l’agent" }).click();
  await gone(popup);
  await gone(page.getByText("Miaou, qui suis-je ?"));
}

/** One's own space, reached from the private messages, in no workspace. */
async function keepsASpaceOfOnesOwn(world: World): Promise<void> {
  const { page } = world;
  await page.goto(world.server.origin);
  await openAgentsSpace(page);
  const mine = page.getByRole("navigation", { name: "Mon espace" });
  await mine.getByRole("link", { name: "Bibliothèque" }).click();
  await page.waitForURL(/\/library$/);
  await button(page, "Nouvelle note").waitFor();
  await shot(page, "t9-space-library");
  await mine.getByRole("link", { name: "Agenda" }).click();
  await button(page, "+ Événement").waitFor();
  await shot(page, "t9-space-agenda");
  await openWorkspace(page);
  await gone(mine);
}

/** Deleted from its page, gone from the lists, then taken back. */
async function deletesAnAgent(world: World): Promise<void> {
  const { page } = world;
  await page.goto(world.server.origin);
  await openAgentPage(page, "nouveau");
  await button(page, "Supprimer l’agent").click();
  const dialog = page.getByRole("dialog", { name: /^Supprimer / });
  await shot(page, "delete-agent");
  await button(dialog, "Supprimer").click();
  await page.waitForURL(/\/agents$/);
  const card = page.getByRole("link", { name: /@nouveau/ });
  await gone(card);
  await shot(page, "delete-agent-gone");
  await openWorkspace(page);
  await page.waitForURL(/\/w\//);
  const home = new URL(page.url()).pathname.split("/")[2] ?? "";
  await page.goto(`${world.server.origin}/w/${home}/org`);
  const line = page.locator("p").filter({ hasText: /^Retrait de .+appliqué/ });
  await line.first().waitFor();
  await shot(page, "delete-agent-history");
  await button(line.first(), "Annuler").click();
  await gone(line);
  await openAgentsSpace(page);
  await card.first().waitFor();
}

export function personalSteps(world: () => World): void {
  test("slice 9: a space of one's own, outside the workspaces", () =>
    keepsASpaceOfOnesOwn(world()));
  test("slice 9: a new agent can be given up halfway", () =>
    givesUpACreation(world()));
  test("slice 9: a personal agent follows its human", () =>
    takesAPersonalAgentAlong(world()));
  test("an agent deleted from its page, then taken back", () =>
    deletesAnAgent(world()));
}
