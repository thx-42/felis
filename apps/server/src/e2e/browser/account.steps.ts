import assert from "node:assert/strict";
import type { Page } from "playwright";
import { expect } from "vitest";
import { runRecoveryLink } from "../harness.ts";
import {
  answered,
  button,
  closeSettings,
  photo,
  saveChanges,
  sees,
  shot,
  write,
} from "./actions.ts";
import { addDevice, replaceDevice } from "./passkey.ts";
import { PASSWORD, type World, watch } from "./world.ts";

export async function editsTheProfile(world: World): Promise<void> {
  const { page } = world;
  // As on Discord: oneself at the bottom left opens the profile settings.
  await page.getByTitle("Modifier mon profil").click();
  await page.waitForURL(/\/settings\?section=profile/);
  await page.locator("#profile-name").fill("Théo");
  await page.locator("#profile-handle").fill("theo");
  await sees(
    page,
    "Les anciens messages qui te mentionnent gardent l’ancien @.",
  );
  await page.locator("#profile-description").fill("Je prépare des voyages.");
  // Leaving with unsaved changes is refused: the bar flashes.
  await page.keyboard.press("Escape");
  await sees(page, "Attention, il reste des modifications non enregistrées !");
  await saveChanges(page);
  await shot(page, "09-profile");
  await closeSettings(page);
  const oneself = page.getByTitle("Modifier mon profil");
  await oneself.filter({ hasText: "Théo" }).click();
  const picture = page.getByRole("img", { name: "Avatar de Théo" });
  await picture.waitFor();
  const before = await picture.getAttribute("src");
  // The banner has its own field beside it.
  await page.getByLabel("Choisir une photo").setInputFiles(await photo(page));
  // The photo is framed before it is kept.
  await button(page, "Valider").click();
  await page
    .locator(`img[alt="Avatar de Théo"]:not([src="${before}"])`)
    .waitFor();
  // The theme is with the preferences now (D-143).
  await page.getByRole("link", { name: "Préférences", exact: true }).click();
  await button(page, "Sombre").click();
  await page.reload();
  await page.locator('html[data-theme="dark"]').waitFor();
  await shot(page, "09-settings-dark");
}

export async function dressesOwnCat(world: World): Promise<void> {
  const { page } = world;
  // From the profile, where one's cat is edited (D-143).
  await page.getByRole("link", { name: "Profil", exact: true }).click();
  await page
    .getByRole("link", { name: "Modifier mon chat", exact: true })
    .click();
  const studio = page.locator(".cat-studio");
  await studio.locator(".cat-studio-presets").waitFor();
  await shot(page, "09-cat-presets");
  await button(studio, "Visage").click();
  expect(await studio.locator(".is-moods button").count()).toBe(10);
  await button(studio, "Neutre").click();
  const desktop = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await studio.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await shot(page, "09-cat-mobile");
  const hero = studio.locator(".cat-studio-hero svg");
  const bounds = await hero.boundingBox();
  assert(bounds);
  await page.mouse.move(
    bounds.x + bounds.width + 10,
    bounds.y + bounds.height / 2,
  );
  await expect
    .poll(async () => {
      const style = await hero.getAttribute("style");
      return Number.parseFloat(style?.split("--gaze-x:")[1] ?? "");
    })
    .toBeGreaterThan(0);
  await page.mouse.move(0, 0);
  await button(studio, "Modèles").click();
  await button(studio, "Biscotte").click();
  await shot(page, "09-cat-models-mobile");
  await button(studio, "Visage").click();
  if (desktop) await page.setViewportSize(desktop);
  await button(studio, "Minimaliste").click();
  await button(studio, "Bleu").click();
  await shot(page, "09-mascot");
  await button(studio, "Classique").click();
  await button(studio, "Modèles").click();
  await studio
    .getByRole("button", { name: "Biscotte", pressed: true })
    .waitFor();
  await button(studio, "Collection").click();
  expect(await studio.locator(".cat-studio-choice").count()).toBe(20);
  await shot(page, "09-cat-collection");
  await button(studio, "Couronne").click();
  await shot(page, "09-my-cat");
  await saveChanges(page);
  await page.reload();
  await button(studio, "Accessoires").click();
  await studio
    .getByRole("button", { name: "Couronne", pressed: true })
    .waitFor();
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
  await button(page, "Ajouter une passkey").click();
  await remove.first().waitFor();
  await replaceDevice(device);
  await button(page, "Ajouter une passkey").click();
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
async function fingerSized(page: Page, name: string) {
  const link = page.getByRole("link", { name }).locator("visible=true");
  expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  return link;
}

async function tapThread(page: Page, name: string): Promise<void> {
  await (await fingerSized(page, name)).tap();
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
    const tabs = page.getByRole("navigation", {
      name: "Navigation principale",
    });
    await tabs.waitFor();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const general = page.getByRole("link", { name: "général", exact: true });
    await general.locator("time").waitFor();
    expect(await general.textContent()).toContain("Minou");
    await shot(page, "11-phone-rooms");
    await tapThread(page, "général");
    await page.getByRole("button", { name: "Sessions", exact: true }).tap();
    await page.getByRole("option", { name: /Prépare la Corée/ }).tap();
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
    await page
      .getByRole("link", { name: /Salons/ })
      .locator("visible=true")
      .tap();
    for (const label of ["Messages", "Moi"]) {
      const tab = tabs.getByRole("link", { name: label });
      const start = performance.now();
      await tab.tap();
      await page.getByRole("heading", { level: 1 }).waitFor();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      if (label === "Messages") {
        if (process.env.FELIS_SHOTS)
          process.stdout.write(
            `Mobile messages visible: ${Math.round(performance.now() - start)} ms\n`,
          );
      }
      await shot(page, `13-phone-${label}`);
      if (label === "Messages") await phoneProfile(page);
    }
  } finally {
    await context.close();
  }
}

async function phoneProfile(page: Page) {
  await tapThread(page, "Minou");
  const more = page.getByRole("button", { name: "Actions de la conversation" });
  await more.tap();
  await page.getByRole("menuitem", { name: "Voir le profil" }).tap();
  const profile = page.getByRole("dialog", { name: /Profil de Minou/ });
  await profile.getByRole("button", { name: "Fermer", exact: true }).tap();
  await more.tap();
  await page.getByRole("menuitem", { name: "Modifier l’agent" }).tap();
  await page.waitForURL(/\/agents\//);
  await page.goto(new URL("/messages", page.url()).href);
}

async function captureDraft(page: Page) {
  const input = page.getByRole("textbox", { name: /^Écrire à / });
  await input.fill("Et pour le retour ?");
  const send = page.getByRole("button", { name: "Envoyer", exact: true });
  await expect.poll(() => send.isEnabled()).toBe(true);
  expect((await send.boundingBox())?.width).toBeGreaterThanOrEqual(44);
  const field = await input.boundingBox();
  const arrow = await send.boundingBox();
  if (!field || !arrow) throw new Error("Missing composer controls");
  expect(field.y + field.height).toBeLessThanOrEqual(arrow.y);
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
