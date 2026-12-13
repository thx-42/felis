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
  // Its card took the list's place; the list is one step back.
  await button(page, "Retour aux fournisseurs").click();
  await page.getByRole("option", { name: /Compatible OpenAI/ }).waitFor();
  await button(page, "Continuer").click();
  await page.waitForURL(/\/welcome\/workspace$/);
}

export async function createWorkspaceAndProvider(world: World): Promise<void> {
  const { page } = world;
  await testsAProvider(world);
  await button(page, "Créer un workspace").waitFor();
  await shot(page, "02a-workspace-intro");
  await button(page, "Créer un workspace").click();
  await page.locator("#workspace-name").fill("Maison");
  await button(page, "Icône du workspace").click();
  await page.getByRole("tab", { name: "Emoji" }).click();
  await shot(page, "02b-face-emoji");
  await page.getByRole("tab", { name: "Chat" }).click();
  await shot(page, "02c-face-cat");
  await page.getByRole("tab", { name: "Image" }).click();
  await page.locator('input[type="file"]').setInputFiles(await photo(page));
  await button(page, "Valider").click();
  await button(page, "Choisir").click();
  await page.locator("img[src^='blob:']").waitFor();
  await shot(page, "02b-workspace");
  await button(page, "Créer le workspace").click();
  await page.waitForURL(/\/agent$/);
}

const question = {
  question: "À quoi dois-je t’aider ?",
  options: ["Voyages et démarches", "Agenda"],
  multiple: true,
  appearance: { hue: 240 },
};

const identity = {
  name: "Minou",
  handle: "minou",
  description: "Voyages et démarches",
  instructions: "Tu es Minou. Tu aides pour les voyages.",
  appearance: { head: "flower" },
};

export async function createFirstAgent(world: World): Promise<void> {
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
    tool: { name: "propose_profile", input: identity },
  });
  await page.getByLabel("Voyages et démarches").check();
  await shot(page, "03-birth-question");
  await write(page, "Et mes factures.");
  const card = page.getByRole("form", { name: "Profil proposé" });
  await card.waitFor();
  const sent = fake.calls.at(-1)?.body ?? "";
  expect(sent).toContain("Voyages et démarches\\n\\nEt mes factures.");
  expect(await card.getByLabel("@handle").inputValue()).toBe("minou");
  await card.getByText("disponible", { exact: true }).waitFor();
  await shot(page, "03-birth-card");
  fake.queue({ chunks: ["Bonjour, ", "je suis Minou."] });
  await card.getByRole("button", { name: "Appliquer" }).click();
}

export async function arrivesInGeneral(world: World): Promise<void> {
  const { page } = world;
  await answered(page, "Bonjour, je suis Minou.");
  await sees(page, "Prochaines étapes :");
  expect(page.url()).toMatch(/\/w\/[^/]+\/t\//);
  await shot(page, "04-arrival");
}
