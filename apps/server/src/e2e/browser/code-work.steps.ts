import { expect } from "vitest";
import { button, shot } from "./actions.ts";
import type { World } from "./world.ts";

/** What the conversation makes is beside it: the changes, the page, a shell, full screen. */
export async function looksAtTheResult(world: World): Promise<void> {
  const { page } = world;
  const pressed = (name: string) =>
    page.getByRole("button", { name, exact: true, pressed: true });
  // A branch's work shows as changes, not on the project's own page.
  await pressed("Changements").waitFor();
  await button(page, "Terminal").click();
  await pressed("Terminal").waitFor();
  await button(page, "Aperçu").click();
  await shot(page, "88-code-preview");
  const composer = page.getByRole("textbox", { name: /^Écrire à / });
  await button(page, "Plein écran").click();
  await button(page, "Quitter le plein écran").waitFor();
  await expect
    .poll(async () => (await composer.boundingBox())?.width ?? 0)
    .toBeLessThan(20);
  await shot(page, "88a-code-full");
  await page.keyboard.press("Escape");
  await button(page, "Plein écran").waitFor();
  await button(page, "Changements").click();
}

/** On a phone: the conversation, its result, and the list behind the back button. */
export async function worksOnAPhone(world: World): Promise<void> {
  const { page } = world;
  const size = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "Résultat").waitFor();
  await shot(page, "89-code-phone-chat");
  await button(page, "Résultat").click();
  await button(page, "Changements").waitFor();
  await shot(page, "89a-code-phone-result");
  await button(page, "Conversations").click();
  await shot(page, "89b-code-phone-list");
  await button(page, "Nouvelle conversation").click();
  await page
    .getByRole("heading", { name: "Qu’est-ce qu’on fabrique ?" })
    .waitFor();
  await shot(page, "89c-code-phone-home");
  const wide = await page.evaluate(
    "document.documentElement.scrollWidth - innerWidth",
  );
  expect(wide).toBeLessThanOrEqual(0);
  if (size) await page.setViewportSize(size);
  await shot(page, "89d-code-home-resume");
  await page
    .getByRole("button", { name: /Commence par la page/ })
    .first()
    .click();
  await page.waitForURL(/session=/);
}
