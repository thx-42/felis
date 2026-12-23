import type { Locator, Page } from "playwright";
import { expect } from "vitest";
import { runRecoveryLink } from "../harness.ts";
import {
  answered,
  button,
  openSession,
  openWorkspace,
  photo,
  saveChanges,
  sees,
  shot,
  write,
} from "./actions.ts";
import { addDevice, replaceDevice } from "./passkey.ts";
import { phoneProfile } from "./phone-profile.steps.ts";
import { PASSWORD, type World, watch } from "./world.ts";

export async function editsTheProfile(world: World): Promise<void> {
  const { page } = world;
  // Oneself, under the column, opens the settings on the profile.
  await page.getByRole("link", { name: "Teo", exact: true }).click();
  await page.waitForURL(/\/settings/);
  const list = page.getByRole("navigation", { name: "Réglages" });
  await page.locator("#profile-name").fill("Théo");
  await page.locator("#profile-handle").fill("theo");
  await sees(
    page,
    "Les anciens messages qui te mentionnent gardent l’ancien @.",
  );
  await page.locator("#profile-description").fill("Je prépare des voyages.");
  // Leaving with unsaved changes is refused: the bar flashes.
  await page.getByRole("link", { name: "Agenda", exact: true }).click();
  await sees(page, "Attention, il reste des modifications non enregistrées !");
  await saveChanges(page);
  await shot(page, "09-profile");
  const oneself = page.getByRole("link", { name: "Théo", exact: true });
  const picture = oneself.locator("img");
  await picture.waitFor();
  const before = await picture.getAttribute("src");
  // The banner has its own line under it.
  await page.getByLabel("Choisir une photo").setInputFiles(await photo(page));
  // The photo is framed before it is kept.
  await button(page, "Valider").click();
  await expect.poll(() => picture.getAttribute("src")).not.toBe(before);
  await list.getByRole("link", { name: "Apparence", exact: true }).click();
  await button(page, "Sombre").click();
  await page.reload();
  await page.locator('html[data-theme="dark"]').waitFor();
  await shot(page, "09-settings-dark");
}

/** One's cat, dressed on the whole window: a part, then a choice around it. */
export async function dressesOwnCat(world: World): Promise<void> {
  const { page } = world;
  const open = async () => {
    await page.getByRole("link", { name: "Profil et chat" }).click();
    await page.getByRole("link", { name: "Modifier mon chat" }).click();
    await page.getByRole("group", { name: "Mon chat" }).waitFor();
  };
  const parts = page.getByRole("group", { name: "Mon chat" });
  const worn = (name: string) =>
    page.getByRole("button", { name, exact: true, pressed: true });
  await open();
  await button(parts, "Humeur").click();
  await shot(page, "09-cat-mood");
  const desktop = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await shot(page, "09-cat-mobile");
  await button(parts, "Modèles").click();
  await button(page, "Biscotte").click();
  await shot(page, "09-cat-models-mobile");
  if (desktop) await page.setViewportSize(desktop);
  await button(parts, "Dessin").click();
  await button(page, "Minimaliste").click();
  await shot(page, "09-mascot");
  await button(page, "Classique").click();
  await button(parts, "Modèles").click();
  await worn("Biscotte").waitFor();
  await button(parts, "Tête").click();
  await button(page, "Bonnet").click();
  await worn("Bonnet").waitFor();
  // A worn thing has its own colour (24 shades); taking it back is one press.
  const shades = page.getByRole("group", { name: "Couleur : Bonnet" });
  expect(await shades.getByRole("button").count()).toBe(24);
  await shades.getByRole("button").nth(8).click();
  await button(page, "Couronne").click();
  await shot(page, "09-my-cat");
  await button(page, "Garder").click();
  await page.getByRole("heading", { name: "Profil et chat" }).waitFor();
  await page.reload();
  await open();
  await worn("Couronne").waitFor();
  await button(page, "Retour").click();
  await page.getByRole("link", { name: "Sécurité", exact: true }).click();
}

/** The password, then the passkey when the account has one. */
async function signIn(
  world: World,
  page: Page,
  { withPasskey = false } = {},
): Promise<void> {
  await page.goto(`${world.server.origin}/login`);
  await page.locator("#login-handle").fill("theo");
  await page.locator("#login-password").fill(PASSWORD);
  await button(page, "Se connecter").click();
  if (withPasskey) await button(page, "Confirmer avec ma passkey").click();
  await page.waitForURL(/\/w\//);
}

export async function revokesASession(world: World): Promise<void> {
  const context = await world.browser.newContext({ locale: "fr-FR" });
  try {
    const other = await watch(context, world.problems);
    await signIn(world, other);
    await world.page.goto(`${world.server.origin}/settings?section=security`);
    const security = world.page.locator("#security");
    const close = security.getByRole("button", { name: "Fermer" });
    await close.first().waitFor();
    const open = await close.count();
    expect(open).toBe(1);
    await close.click();
    await close.waitFor({ state: "hidden" });
    await other.reload();
    await other.waitForURL(/\/login/);
  } finally {
    await context.close();
  }
}

export async function managesPasskeys(world: World): Promise<void> {
  const { page } = world;
  const device = await addDevice(page);
  const security = page.locator("#security");
  const remove = security.getByRole("button", { name: "Supprimer" });
  const add = button(page, "Ajouter");
  await security.getByRole("button", { name: /passkey/i }).click();
  await add.click();
  await remove.first().waitFor();
  await replaceDevice(device);
  await add.click();
  await remove.nth(1).waitFor();
  await shot(page, "10-security");
  await remove.first().click();
  await remove.nth(1).waitFor({ state: "hidden" });
  await button(page, "Se déconnecter").click();
  await page.waitForURL(/\/login/);
  await signIn(world, page, { withPasskey: true });
}

export async function recoversALostPassword(world: World): Promise<void> {
  const { origin } = world.server;
  const token = await runRecoveryLink({ dataDir: world.dataDir, origin });
  const context = await world.browser.newContext({ locale: "fr-FR" });
  try {
    const page = await watch(context, world.problems);
    await page.goto(`${origin}/recovery#${token}`);
    await page.locator("#recovery-password").fill(PASSWORD);
    await page.locator("#recovery-confirmation").fill(PASSWORD);
    await button(page, "Enregistrer le nouveau mot de passe").click();
    await page.waitForURL(/\/w\//);
    await context.clearCookies();
    await page.goto(`${origin}/recovery#${token}`);
    await page.reload();
    await page.locator("#recovery-password").fill(PASSWORD);
    await page.locator("#recovery-confirmation").fill(PASSWORD);
    await button(page, "Enregistrer le nouveau mot de passe").click();
    await page.getByRole("alert").waitFor();
  } finally {
    await context.close();
  }
  // A recovery closes every session, this browser's included.
  await signIn(world, world.page);
}

async function overflow(page: Page): Promise<number> {
  return Number(
    await page.evaluate("document.documentElement.scrollWidth - innerWidth"),
  );
}

/** At least Apple's minimum touch target, the `--touch` token. */
async function fingerSized(target: Locator): Promise<Locator> {
  expect((await target.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  return target;
}

export async function worksOnAPhone(world: World): Promise<void> {
  const context = await world.browser.newContext({
    locale: "fr-FR",
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    storageState: await world.desktop.storageState(),
  });
  try {
    const page = await watch(context, world.problems);
    await page.goto(world.server.origin);
    const dock = page.getByRole("navigation", {
      name: "Navigation principale",
    });
    await openWorkspace(page);
    await dock.waitFor();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const general = page.getByRole("link", { name: /^général/ });
    await general.locator("time").waitFor();
    expect(await general.textContent()).toContain("Minou");
    await shot(page, "11-phone-rooms");
    await (await fingerSized(general)).tap();
    await openSession(page, /Prépare la Corée/);
    // Both sessions have the same field: the chosen one must be there first.
    await answered(page, "Cap sur Séoul.");
    const bar = page.locator('[data-tour="composer"]');
    expect((await bar.boundingBox())?.height).toBeLessThanOrEqual(96);
    await shot(page, "11-bis-phone-session");
    world.fake.queue({ chunks: ["Bien reçu sur le téléphone."] });
    await write(page, "Depuis le téléphone.");
    await answered(page, "Bien reçu sur le téléphone.");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await shot(page, "12-phone-conversation");
    await captureDraft(page);
    await page.getByRole("link", { name: "Salons", exact: true }).tap();
    for (const place of ["Aujourd’hui", "Fichiers", "Outils", "Messages"]) {
      await (await fingerSized(dock.getByRole("link", { name: place }))).tap();
      await page.getByRole("heading", { level: 1 }).waitFor();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await shot(page, `13-phone-${place}`);
    }
    await phoneProfile(page);
  } finally {
    await context.close();
  }
}

async function captureDraft(page: Page) {
  const input = page.getByRole("textbox", { name: /^Écrire à / });
  await input.fill("Et pour le retour ?");
  const send = page.getByRole("button", { name: "Envoyer", exact: true });
  await expect.poll(() => send.isEnabled()).toBe(true);
  const field = await input.boundingBox();
  const arrow = await send.boundingBox();
  if (!field || !arrow) throw new Error("Missing composer controls");
  expect(field.x + field.width).toBeLessThanOrEqual(arrow.x);
  await shot(page, "phone-draft");
  await input.fill(
    "Et pour le retour ?\nJe préfère partir dimanche.\nTu peux regarder les trains ?",
  );
  await expect
    .poll(async () => (await input.boundingBox())?.height)
    .toBeGreaterThan(48);
  await shot(page, "phone-lines");
  await input.fill("");
}
