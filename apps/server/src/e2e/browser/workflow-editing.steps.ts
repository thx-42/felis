import { shot } from "./actions.ts";
import type { World } from "./world.ts";

/**
 * Tranche 9: a right click on the empty canvas offers the blocks; the "Si"
 * block lands there with a "Oui" and a "Non" way out.
 */
export async function addsABlockByRightClick(world: World): Promise<void> {
  const { page } = world;
  await page.getByRole("button", { name: "Fermer" }).click();
  const pane = page.locator(".workflow-canvas .react-flow__pane");
  const box = await pane.boundingBox();
  if (box === null) throw new Error("The workflow canvas is not on screen.");

  await page.mouse.click(box.x + box.width * 0.8, box.y + 90, {
    button: "right",
  });
  const library = page.getByRole("region", { name: "Ajouter un bloc" });
  await library.getByRole("heading", { name: "Décider ou attendre" }).waitFor();
  await shot(page, "52b-workflow-add-menu");
  await library.getByLabel("Chercher un bloc…").fill("si");
  await library.getByLabel("Chercher un bloc…").press("Enter");

  await library.waitFor({ state: "detached" });
  const block = page.locator(".workflow-card-logic").last();
  await block.getByText("Oui", { exact: true }).waitFor();
  await block.getByText("Non", { exact: true }).waitFor();
  await shot(page, "52c-workflow-if-block");
  await page.getByRole("button", { name: "Réinitialiser" }).click();
}
