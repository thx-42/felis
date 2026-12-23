import { expect } from "vitest";
import {
  answered,
  button,
  photo,
  picks,
  sees,
  shot,
  write,
} from "./actions.ts";
import { API_KEY, INSECURE_HOST, PASSWORD, type World } from "./world.ts";

export async function warnsWithoutHttps(world: World): Promise<void> {
  const context = await world.browser.newContext({ locale: "fr-FR" });
  try {
    const page = await context.newPage();
    await page.goto(`http://${INSECURE_HOST}:${world.server.port}/setup#jeton`);
    await sees(page, /non sécurisée/);
    await sees(page, /les passkeys ne fonctionneront/);
  } finally {
    await context.close();
  }
}

export async function createAccount(world: World): Promise<void> {
  const { page } = world;
  const link = world.server.setupLink();
  if (!link) throw new Error("Aucun lien d’installation dans le journal.");
  await page.goto(link);
  await sees(page, "✓ sécurisée");
  await shot(page, "01-welcome");
  await button(page, "Commencer").click();
  await page.locator("#install-display-name").fill("Teo");
  await page.locator("#install-handle").fill("teo");
  await page.locator('input[type="file"]').setInputFiles(await photo(page));
  // The photo is framed before it is kept.
  await button(page, "Valider").click();
  await page.locator("#install-password").fill(PASSWORD);
  await page.locator("#install-confirmation").fill(PASSWORD);
  await button(page, "Créer mon compte").click();
  await page.waitForURL(/\/welcome$/);
}

export async function testsAProvider(world: World): Promise<void> {
  const { page, fake } = world;
  await page.getByRole("option", { name: /Compatible OpenAI/ }).click();
  await page.locator("#provider-base-url").fill(fake.baseUrl);
  await page.locator("#provider-key").fill(API_KEY);
  await button(page, "Tester et enregistrer").click();
  await sees(page, /1 modèle\b/);
  await shot(page, "02-provider");
  await button(page, "Continuer").click();
  await page.waitForURL(/\/agent$/);
}

const question = {
  question: "À quoi dois-je t’aider ?",
  options: ["Voyages et démarches", "Agenda"],
  multiple: true,
  appearance: { hue: 240 },
};

/** Who the agent born in the chat becomes. */
export type Newborn = { name: string; handle: string };

export const minou: Newborn = { name: "Minou", handle: "minou" };

function identityOf(who: Newborn) {
  return {
    ...who,
    description: "Voyages et démarches",
    instructions: `Tu es ${who.name}. Tu aides pour les voyages.`,
    appearance: { head: "flower" },
  };
}

export async function createFirstAgent(
  world: World,
  who: Newborn = minou,
): Promise<void> {
  const { page, fake } = world;
  await picks(page, "Fournisseur");
  await picks(page, "Modèle", /demo/i);
  fake.queue({
    chunks: ["Salut !"],
    tool: { name: "ask_choices", input: question },
  });
  await button(page, "Faire sa connaissance").click();
  await answered(page, "À quoi dois-je t’aider ?");
  fake.queue({
    chunks: ["Voici ce que je propose."],
    tool: { name: "propose_profile", input: identityOf(who) },
  });
  await page.getByRole("checkbox", { name: /Voyages et démarches/ }).click();
  await shot(page, "03-birth-question");
  await write(page, "Et mes factures.");
  const card = page.getByRole("form", { name: "Profil proposé" });
  await card.waitFor();
  const sent = fake.calls.at(-1)?.body ?? "";
  expect(sent).toContain("Voyages et démarches\\n\\nEt mes factures.");
  expect(await card.getByLabel("@handle").inputValue()).toBe(who.handle);
  await card.getByText("disponible", { exact: true }).waitFor();
  await shot(page, "03-birth-card");
  fake.queue({ chunks: ["Bonjour, ", `je suis ${who.name}.`] });
  await card.getByRole("button", { name: "Appliquer" }).click();
}

export async function arrivesInGeneral(world: World): Promise<void> {
  const { page } = world;
  await answered(page, "Bonjour, je suis Minou.");
  expect(page.url()).toMatch(/\/w\/[^/]+\/t\//);
  await shot(page, "04-arrival");
  const size = page.viewportSize();
  if (size && process.env.FELIS_SHOTS) {
    await page.setViewportSize({ width: 390, height: 844 });
    await answered(page, "Bonjour, je suis Minou.");
    await shot(page, "phone-first");
    await page.setViewportSize(size);
  }
}
