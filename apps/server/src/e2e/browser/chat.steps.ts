import type { Page } from "playwright";
import { expect } from "vitest";
import {
  answered,
  button,
  conversation,
  gone,
  openAgentPage,
  openAgentsSpace,
  saveChanges,
  sees,
  shot,
  write,
} from "./actions.ts";
import type { World } from "./world.ts";

export async function streamsMarkdown(world: World): Promise<void> {
  const { page, fake } = world;
  fake.queue({ chunks: ["Voici ", "**du gras**."] });
  await write(page, "Montre-moi du gras.");
  await answered(page, "du gras");
  await gone(conversation(page).getByText("**du gras**"));
}

export async function stopsAnAnswer(world: World): Promise<void> {
  const { page, fake } = world;
  fake.queue({ chunks: ["Début de réponse ", "jamais vue."], blockAfter: 1 });
  await write(page, "Parle longtemps.");
  await answered(page, "Début de réponse");
  await sees(page, "Minou est en train d’écrire…");
  await shot(page, "05-typing");
  await button(page, "Arrêter").click();
  await sees(page, "Réponse arrêtée.");
  fake.release();
  await page.reload();
  await answered(page, "Début de réponse");
  expect(await page.getByText("jamais vue.").count()).toBe(0);
}

export async function survivesAReload(world: World): Promise<void> {
  const { page, fake } = world;
  fake.queue({
    chunks: ["Avant la coupure, ", "après la coupure."],
    blockAfter: 1,
  });
  await write(page, "Raconte.");
  await answered(page, "Avant la coupure,");
  await page.reload();
  await answered(page, "Avant la coupure,");
  fake.release();
  await answered(page, "Avant la coupure, après la coupure.");
}

/** A right click on the message holding this text. */
async function onMessage(page: Page, text: string, item: string) {
  await conversation(page).getByText(text).first().click({ button: "right" });
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

const room = (page: Page) =>
  page.getByRole("link", { name: "général", exact: true });

/** A temporary thread is never listed and is gone once left. */
async function leavesNothingBehind(world: World): Promise<void> {
  const { page, fake } = world;
  // The first « Entrée » takes the menu's suggestion, the second sends it:
  // the suggestion must be on screen before the first one.
  const composer = page.getByRole("textbox", { name: /^Écrire à / });
  await composer.fill("/temp");
  await page.getByRole("option", { name: /temp/ }).first().waitFor();
  await composer.press("Enter");
  await composer.press("Enter");
  await page.getByRole("heading", { name: "Fil temporaire" }).waitFor();
  const address = new URL(page.url()).pathname.split("/").at(-1);
  fake.queue({ chunks: ["Entre nous."] });
  await write(page, "Un secret.");
  await answered(page, "Entre nous.");
  await shot(page, "05-quater-temporary");
  const erased = page.waitForResponse(
    (response) => response.request().method() === "DELETE",
  );
  await room(page).click();
  expect((await erased).status()).toBe(204);
  const gone404 = await page.request.get(
    `${world.server.origin}/api/threads/${address}/messages`,
  );
  expect(gone404.status()).toBe(404);
  expect(await page.getByRole("link", { name: /Fil temporaire/ }).count()).toBe(
    0,
  );
}

/** The room opens on its latest session: its first one is in the list. */
async function firstSession(page: Page): Promise<void> {
  await room(page).click();
  await page.getByRole("button", { name: "Sessions", exact: true }).click();
  await page.getByRole("option", { name: /^Montre-moi du gras/ }).click();
  await page.getByRole("heading", { name: "# général" }).waitFor();
}

export async function keepsThreadsApart(world: World): Promise<void> {
  const { page, fake } = world;
  fake.queue({ chunks: ["Cap sur Kyoto."] });
  await write(page, "Prépare le Japon.");
  await answered(page, "Cap sur Kyoto.");

  // Rewriting forks: the new version is answered in a thread of its own.
  await onMessage(page, "Prépare le Japon.", "Modifier");
  await page.getByLabel("Modifier le message").fill("Prépare la Corée.");
  fake.queue({
    chunks: [
      "Cap sur Séoul. J’ai comparé les trajets depuis l’aéroport et retenu le train direct.",
    ],
  });
  await button(page, "Envoyer dans un fil").click();
  await answered(page, "Cap sur Séoul.");
  await shot(page, "05-bis-fork");
  const sent = fake.calls.at(-1)?.body ?? "";
  expect(sent).toContain("Prépare la Corée.");
  expect(sent).not.toContain("Prépare le Japon.");

  await firstSession(page);
  await answered(page, "Cap sur Kyoto.");
  await shot(page, "05-ter-sessions");

  await firstSession(page);
  await write(page, "/new Courses de <samedi>");
  await page.getByRole("heading", { name: "Courses de <samedi>" }).waitFor();

  await firstSession(page);
  await leavesNothingBehind(world);

  await firstSession(page);
  await onMessage(page, "Prépare le Japon.", "Supprimer");
  await button(page, "Supprimer").click();
  await gone(conversation(page).getByText("Prépare le Japon."));
}

export async function opensPrivateThreads(world: World): Promise<void> {
  const { page, fake } = world;
  await openAgentsSpace(page);
  await page.getByLabel("Rechercher un agent").fill("min");
  await shot(page, "06-agents");
  await button(page, "Message privé").click();
  await page.waitForURL(/\/t\//);
  // Private messages: no room, no member list, the agent's sessions beside.
  await page.getByRole("button", { name: "Sessions", exact: true }).waitFor();
  await gone(page.getByRole("link", { name: "Équipe", exact: true }));
  fake.queue({ chunks: ["En privé, je t’écoute."] });
  await write(page, "Tu es là ?");
  await answered(page, "En privé, je t’écoute.");
}

export async function stacksUnreadAnswers(world: World): Promise<void> {
  const { page, fake } = world;
  fake.queue({ chunks: ["Réponse pendant ton absence."], blockAfter: 0 });
  await write(page, "Réponds plus tard.");
  await fake.waitBlocked();
  await page.getByRole("link", { name: "Maison", exact: true }).click();
  // Gone from the private conversation for good, or its answer would be read.
  await page.getByRole("link", { name: "Équipe", exact: true }).waitFor();
  fake.release();
  const unread = page.getByRole("link", { name: "Minou · messages non lus" });
  await unread.waitFor({ timeout: 40_000 });
  await shot(page, "07-unread");
  await unread.click();
  await answered(page, "Réponse pendant ton absence.");
  await gone(unread);
}

export async function editsTheAgent(world: World): Promise<void> {
  const { page, fake } = world;
  await openAgentPage(page, "minou");
  await page.locator("#agent-edit-name").fill("Minou Chef");
  await page.locator("#agent-edit-description").fill("Cheffe des voyages");
  // The tabs keep what was typed: one save covers them all.
  await page
    .getByRole("link", { name: /^Instructions/ })
    .first()
    .click();
  await page.locator("#agent-edit-body").fill("Réponds en alexandrins.");
  await saveChanges(page);
  await page.reload();
  expect(await page.locator("#agent-edit-body").inputValue()).toContain(
    "alexandrins",
  );
  await button(page, "Envoyer un message").click();
  await page.waitForURL(/\/t\//);
  fake.queue({ chunks: ["Douze syllabes, voilà."] });
  await write(page, "Un vers ?");
  await answered(page, "Douze syllabes, voilà.");
  expect(fake.calls.at(-1)?.body).toContain("Réponds en alexandrins.");
}

export async function recoversFromARestart(world: World): Promise<void> {
  const { page, fake } = world;
  fake.queue({ chunks: ["Je réfléchis ", "encore."], blockAfter: 1 });
  await write(page, "Réfléchis.");
  await answered(page, "Je réfléchis");
  await world.restart(() => fake.release());
  await page
    .getByText("Réponse interrompue par un redémarrage.")
    .waitFor({ timeout: 30_000 });
  await shot(page, "08-interrupted");
  fake.queue({ chunks: ["Cette fois c’est fini."] });
  await button(page, "Relancer un tour").click();
  await answered(page, "Cette fois c’est fini.");
}

/** Written while Minou works, a message reaches it at its next step. A right click answers. */
export async function writesWhileWorkingAndReplies(
  world: World,
): Promise<void> {
  const { page, fake } = world;
  fake.queue(
    { chunks: ["Première partie ", "puis la fin."], blockAfter: 1 },
    { chunks: ["Bien reçu, j’ajoute un titre."] },
  );
  await write(page, "Raconte une histoire.");
  await answered(page, "Première partie");
  await sees(page, "Message lu à la prochaine étape");
  await write(page, "Et ajoute un titre.");
  await sees(page, "Pas encore lu : il le lira à sa prochaine étape.");
  await shot(page, "07-pending-message");
  fake.release();
  await answered(page, "Bien reçu, j’ajoute un titre.");
  await gone(
    page.getByText("Pas encore lu : il le lira à sa prochaine étape."),
  );
  fake.queue({ chunks: ["Plus court, promis."] });
  await conversation(page)
    .getByText("Bien reçu, j’ajoute un titre.")
    .click({ button: "right" });
  await page.getByRole("menuitem", { name: "Répondre" }).click();
  await sees(page, "Réponse à Minou");
  await write(page, "Plus court ?");
  await answered(page, "Plus court, promis.");
  await page
    .getByRole("button", { name: "Aller au message de Minou" })
    .waitFor();
  await shot(page, "07-reply");
}

export async function answersFromToday({ page, fake }: World) {
  const question = "Quel trajet dois-je préparer ?";
  fake.queue(
    {
      chunks: [],
      tool: {
        name: "ask_user",
        input: { question, options: ["Train direct", "Avec une escale"] },
      },
    },
    { chunks: ["Je prépare le trajet direct."] },
  );
  await write(page, "Compare les trajets.");
  await page.getByRole("heading", { name: question }).waitFor();
  const today = await page.context().newPage();
  try {
    // The question belongs to this conversation's space, and so does its Today.
    await today.goto(page.url().replace(/\/t\/[^/]+.*$/, "/today"));
    await today.waitForURL("**/w/*/today");
    const option = today.getByRole("radio", { name: "Train direct" });
    await option.waitFor();
    await today.evaluate(
      "document.fonts.ready.then(()=>document.activeViewTransition?.finished)",
    );
    await today
      .getByText(
        "J’ai comparé les trajets depuis l’aéroport et retenu le train direct.",
        { exact: true },
      )
      .waitFor();
    await shot(today, "today");
    await today.setViewportSize({ width: 390, height: 844 });
    await option.waitFor();
    await shot(today, "phone-today");
    await option.check();
    await button(today, "Envoyer").click();
    await gone(option);
    await answered(page, "Je prépare le trajet direct.");
  } finally {
    await today.close();
    await page.bringToFront();
  }
}
