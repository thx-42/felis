import type { Page } from "playwright";
import { expect, test } from "vitest";
import {
  answered,
  button,
  gone,
  openAgentPage,
  openAgents,
  openSpaces,
  openWorkspace,
  picks,
  sees,
  shot,
} from "./actions.ts";
import { openRoomSheet } from "./rooms.steps.ts";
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

/** Its line among those of the room, from the top of the conversation. */
async function opensItsCard(page: Page): Promise<void> {
  const sheet = await openRoomSheet(page);
  await sheet.getByRole("button", { name: /^Nouvel agent/ }).click();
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
  await button(page, "Créer et lui parler").click();
  await sees(page, hello);

  await page.goto(`${origin}/w/${home}`);
  const spaces = await openSpaces(page);
  await button(spaces, "Nouvel espace de travail").click();
  const dialog = page.getByRole("dialog", { name: "Nouvel espace de travail" });
  await dialog.getByLabel("Nom de l’espace").fill("Bureau");
  await shot(page, "t9-new-workspace");
  await dialog.getByRole("button", { name: "Créer" }).click();
  await page.waitForURL(
    (url) =>
      url.pathname.startsWith("/w/") && url.pathname.split("/")[2] !== home,
  );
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
  await button(page, "Nouvel agent").click();
  const popup = page.getByRole("dialog", { name: "Créer un agent" });
  await picks(popup, "Fournisseur");
  await picks(popup, "Modèle", /demo/i);
  await shot(page, "t9-new-agent");
  fake.queue({ chunks: ["Miaou, qui suis-je ?"] });
  await popup.getByRole("button", { name: "Créer et lui parler" }).click();
  await popup.getByText("Miaou, qui suis-je ?").waitFor();
  await shot(page, "t9-new-agent-birth");
  await popup.getByRole("button", { name: "Annuler la création" }).click();
  await popup.getByRole("button", { name: "Effacer l’agent" }).click();
  await gone(popup);
  await gone(page.getByText("Miaou, qui suis-je ?"));
  // ⌘K finds it too, by what one wants to do.
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("créer un agent");
  await shot(page, "t9-search-new-agent");
  await page.getByRole("option", { name: "Nouvel agent", exact: true }).click();
  await popup.getByRole("button", { name: "Annuler" }).click();
  await gone(popup);
}

/** One's own space, reached from the private messages, in no workspace. */
async function keepsASpaceOfOnesOwn(world: World): Promise<void> {
  const { page } = world;
  await page.goto(world.server.origin);
  const spaces = await openSpaces(page);
  await spaces.getByRole("button", { name: /^Mon espace/ }).click();
  await button(page, "Mon espace, changer d’espace")
    .or(button(page, "Espace Mon espace, changer d’espace"))
    .waitFor();
  await page.getByRole("link", { name: "Fichiers", exact: true }).click();
  await page.getByRole("tab", { name: "Notes", exact: true }).click();
  await button(page, "Nouvelle note").waitFor();
  await shot(page, "t9-space-library");
  await page.getByRole("link", { name: "Agenda", exact: true }).click();
  await button(page, "Ajouter").waitFor();
  // One's own space has no team nor rooms: nobody else is there.
  await gone(page.getByRole("link", { name: "Équipe", exact: true }));
  await shot(page, "t9-space-agenda");
  await openWorkspace(page);
  await page
    .getByRole("link", { name: "Tous les outils", exact: true })
    .click();
  await page.getByRole("link", { name: "Équipe", exact: true }).waitFor();
}

/** Deleted from its page, gone from the lists, then taken back. */
async function deletesAnAgent(world: World): Promise<void> {
  const { page } = world;
  await page.goto(world.server.origin);
  await openAgentPage(page, "Nouvel agent");
  await button(page, "Supprimer").click();
  const dialog = page.getByRole("dialog", { name: /^Supprimer / });
  await shot(page, "delete-agent");
  await button(dialog, "Supprimer").click();
  await page.waitForURL(/\/agents$/);
  const card = page.getByRole("button", {
    name: /^Message privé · Nouvel agent/,
  });
  await gone(card);
  await shot(page, "delete-agent-gone");
  await openWorkspace(page);
  await page.waitForURL(/\/w\//);
  const home = new URL(page.url()).pathname.split("/")[2] ?? "";
  await page.goto(`${world.server.origin}/w/${home}/org`);
  await page.getByRole("button", { name: /^Travailler ensemble/ }).click();
  const line = page
    .locator(".m-row")
    .filter({ hasText: /^Retrait de .+appliqué/ });
  await line.first().waitFor();
  await shot(page, "delete-agent-history");
  await button(line.first(), "Annuler").click();
  await gone(line);
  await openAgents(page);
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
