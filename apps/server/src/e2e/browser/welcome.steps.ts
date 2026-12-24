import { meSchema, sidebarSchema } from "@felis/shared";
import { expect } from "vitest";
import {
  answered,
  button,
  gone,
  openWorkspace,
  shot,
  write,
} from "./actions.ts";
import { createFirstAgent } from "./install.steps.ts";
import type { World } from "./world.ts";

/** The space made while adopting becomes « Maison », with its one room. */
export async function settlesInMaison(world: World): Promise<void> {
  const { page } = world;
  const { origin } = world.server;
  const headers = { origin };
  const at = (path: string) => `${origin}/api${path}`;
  const me = await page.request.get(at("/me"));
  const id = meSchema.parse(await me.json()).workspaces[0]?.id ?? "";
  const named = await page.request.patch(at(`/workspaces/${id}`), {
    headers,
    data: { name: "Maison", locale: "fr", timezone: "Europe/Paris" },
  });
  expect(named.ok()).toBe(true);
  const sidebar = await page.request.get(at(`/workspaces/${id}/sidebar`));
  const { rooms } = sidebarSchema.parse(await sidebar.json());
  expect(rooms.map((room) => room.name)).toEqual([
    "général",
    "courses",
    "école",
  ]);
  for (const room of rooms.slice(1)) {
    await page.request.delete(at(`/rooms/${room.id}`), { headers });
  }
  await page.reload();
}

const tourTexts = [
  /Je te fais faire le tour/,
  /notre conversation privée/,
  /Voici Famille, ton espace de travail/,
  /Les salons/,
  /Donne un objectif/,
  /L’équipe/,
  /Les réglages :/,
  /je connais Felis par cœur/,
];

/** On arrival the agent shows the app around, one bubble at a time. */
export async function takesTheTour(world: World): Promise<void> {
  const { page } = world;
  const start = page.url();
  const tour = page.getByRole("dialog", { name: "Visite" });
  for (const [index, text] of tourTexts.entries()) {
    await tour.getByText(text).waitFor();
    // The halo glides to its place: the board is taken once it is there.
    await page.waitForTimeout(700);
    await shot(page, `t26-03-tour-${index + 1}`);
    const last = index === tourTexts.length - 1;
    const next = index === 0 ? "C’est parti" : last ? "Terminer" : "Suivant";
    await button(tour, next).click();
  }
  await gone(tour);
  // It ends back in the private talk it started from.
  await page.waitForURL(start);
}

/** Seen again from the settings, and left at once with Escape. */
export async function replaysTheTour(world: World): Promise<void> {
  const { page } = world;
  const start = page.url();
  await page.goto(new URL("/settings", start).href);
  await button(page, "Revoir la visite").click();
  const tour = page.getByRole("dialog", { name: "Visite" });
  await tour.getByText(tourTexts[0] ?? "").waitFor();
  await page.keyboard.press("Escape");
  await gone(tour);
  await page.goto(start);
}

/** Asked where a setting is, the agent answers with a card that leads there. */
export async function opensAPlaceCard(world: World): Promise<void> {
  const { page, fake } = world;
  // The card ends the answer: the model is not called again after it.
  fake.queue({
    chunks: ["Je te montre."],
    tool: { name: "show_place", input: { place: "workspace.providers" } },
  });
  await write(page, "Comment ajouter un fournisseur ?");
  await answered(page, "Je te montre.");
  await shot(page, "t26-04-place-card");
  await page
    .getByRole("link", { name: "Ouvrir Fournisseurs d’IA · Maison" })
    .click();
  await page.waitForURL(/\/settings\?section=providers/);
  await page.locator('[data-glow="providers"].glow').waitFor();
  await shot(page, "t26-05-place-glow");
}

/** The workspace's own agent, Minou, born from « Maison » for the next steps. */
export async function bornInTheWorkspace(world: World): Promise<void> {
  const { page } = world;
  await page.goto(world.server.origin);
  await openWorkspace(page);
  await page.waitForURL(/\/w\//);
  const home = new URL(page.url()).pathname.split("/")[2] ?? "";
  await page.goto(`${world.server.origin}/welcome/${home}/agent`);
  await createFirstAgent(world);
}
