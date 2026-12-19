import { totpNow } from "@felis/shared";
import type { Page } from "playwright";
import { button, sees, shot } from "./actions.ts";
import { PASSWORD, type World } from "./world.ts";

const field = (page: Page, label: string) =>
  page.getByLabel(label, { exact: true });

/** The key the enrolment shows beside its QR code. */
async function shownKey(page: Page): Promise<string> {
  const key = await page.locator("form code").first().textContent();
  if (!key) throw new Error("the 2FA key is not shown");
  return key;
}

/** Tranche 7, 1: the account turns 2FA on, then opens the vault. */
export async function opensTheVault(world: World): Promise<string> {
  const { page } = world;
  await page.goto(world.server.origin);
  await page.getByRole("link", { name: "Bibliothèque", exact: true }).click();
  await page.getByRole("link", { name: "Coffre", exact: true }).click();
  await sees(page, "Coffre-fort verrouillé");
  await page.locator("#safe-password").fill(PASSWORD);
  await button(page, "Continuer").click();
  await sees(page, "Active l’A2F pour ouvrir le coffre");
  await shot(page, "70-vault-locked");
  await button(page, "Activer l’A2F").click();
  const key = await shownKey(page);
  await shot(page, "71-vault-enroll");
  await field(page, "3. Code affiché par l’application").fill(
    totpNow(key).code,
  );
  await button(page, "Activer").click();
  await sees(page, "Code de l’application d’authentification");
  await field(
    page,
    "Étape 2 sur 2. Le code à 6 chiffres affiché par ton application.",
  ).fill(totpNow(key).code);
  await button(page, "Ouvrir le coffre").click();
  await sees(page, /se verrouille dans/);
  return key;
}

/** Tranche 7, 2-3: a login with its 2FA key, shown masked, then locked. */
export async function keepsALogin(world: World): Promise<void> {
  const { page } = world;
  await opensTheVault(world);
  await button(page, "Ajouter").click();
  await page.getByRole("menuitem", { name: "Identifiant" }).click();
  await field(page, "Nom").fill("tdac");
  await field(page, "À quoi il sert (lu par les agents et le garde)").fill(
    "Carte d’arrivée",
  );
  await field(page, "Nom d’utilisateur").fill("teo@exemple.fr");
  await field(page, "Mot de passe").fill("pa55-tdac");
  await field(page, "Clé A2F du site").fill("JBSWY3DPEHPK3PXP");
  await field(page, "Sites").fill("tdac.immigration.go.th");
  await page.getByLabel("Tous les agents").check();
  await button(page, "Enregistrer").click();
  await sees(page, "Utilisations par les agents");
  await sees(page, /Code A2F du site/);
  if ((await page.locator("article").textContent())?.includes("pa55-tdac")) {
    throw new Error("the password shows before « Afficher »");
  }
  await shot(page, "72-vault-item");
  await button(page, "Verrouiller").click();
  await sees(page, "Coffre-fort verrouillé");
}
