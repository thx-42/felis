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

/** The first run (D-406): a cat, then five questions in the conversation. */
export async function adoptsACat(
  world: World,
  name: string,
  who: "Avec ma famille" | "Juste moi",
): Promise<void> {
  const { page, fake } = world;
  const says = (text: string | RegExp) =>
    page.getByRole("log").getByText(text).waitFor();
  await sees(page, "Un chat rien que pour toi");
  await shot(page, "adopt-1-cover");
  await button(page, "Choisir mon chat").click();
  await button(page, "Couleur 7").click();
  await page.getByLabel("Son nom").fill(name);
  await shot(page, "adopt-2-choose");
  await button(page, `Adopter ${name}`).click();
  await says("Et toi, comment je t’appelle ?");
  expect(await page.getByLabel("Ton prénom").inputValue()).toBe("Teo");
  await button(page, "Envoyer").click();
  await button(page, "Plus tard").click();
  await says(/il me faut une IA/);
  await shot(page, "adopt-3-ai");
  await button(page, "J’ai une clé d’API").click();
  await page.getByRole("option", { name: /Compatible OpenAI/ }).click();
  await page.locator("#provider-base-url").fill(fake.baseUrl);
  await page.locator("#provider-key").fill(API_KEY);
  await button(page, "Tester et enregistrer").click();
  await sees(page, /1 modèle\b/);
  await shot(page, "adopt-4-linked");
  await button(page, "C’est fait").click();
  await button(page, "Mes papiers").click();
  await button(page, who).click();
  if (who === "Avec ma famille") {
    await says(/Je te propose cet espace/);
    await shot(page, "adopt-5-space");
    await button(page, "Créer l’espace").click();
    await says(/« Famille » est prêt/);
  }
  await button(page, "Entrer dans Felis").click();
  await page.waitForURL(/\/w\/[^/]+\/t\//);
  // The tour stands in front of the conversation.
  await page
    .getByText(/Envoie-moi un premier papier, une photo/)
    .last()
    .waitFor();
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
