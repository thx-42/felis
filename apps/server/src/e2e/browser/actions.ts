import type { Locator, Page } from "playwright";

export function button(page: Page | Locator, name: string): Locator {
  return page.getByRole("button", { name, exact: true });
}

/**
 * Picks in felis's own list, which opens over the page: the first option when
 * none is named.
 */
export async function picks(
  scope: Page | Locator,
  field: string,
  option?: RegExp,
): Promise<void> {
  await scope.getByRole("button", { name: new RegExp(`^${field} : `) }).click();
  const page = "page" in scope ? scope.page() : scope;
  const options = page.getByRole("menuitemradio");
  await (option ? options.filter({ hasText: option }) : options)
    .first()
    .click();
}

/** Resolves once the text is on screen; the timeout is the failure. */
export async function sees(page: Page, text: string | RegExp): Promise<void> {
  await page.getByText(text).first().waitFor();
}

export async function gone(locator: Locator): Promise<void> {
  await locator.first().waitFor({ state: "hidden" });
}

export async function write(page: Page, text: string): Promise<void> {
  const composer = page.getByRole("textbox", { name: /^Écrire à / });
  await composer.fill(text);
  await composer.press("Enter");
}

export function conversation(page: Page): Locator {
  return page.getByRole("region", { name: /^Messages de / });
}

export async function answered(page: Page, text: string): Promise<void> {
  await conversation(page).getByText(text).first().waitFor();
}

/**
 * Clicks inside a sandboxed page. Chromium runs it in a process of its own and
 * hands it the mouse a moment after showing it: until then a click lands on the
 * iframe around it, and is lost. Only a hover the page has seen proves it is ready.
 */
export async function pressInFrame(target: Locator): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    // The mouse has to move for the page to hear about it.
    await target.hover({ position: { x: 4 + (attempt % 2), y: 4 } });
    if (await target.evaluate((element) => element.matches(":hover"))) {
      await target.click();
      return;
    }
    await new Promise((done) => setTimeout(done, 50));
  }
  throw new Error("The isolated page never received the mouse.");
}

/** Saves a screenshot for a human look, only when FELIS_SHOTS names a folder. */
export async function shot(page: Page, name: string): Promise<void> {
  const folder = process.env.FELIS_SHOTS;
  if (folder) await page.screenshot({ path: `${folder}/${name}.png` });
}

/** A real PNG, to feed the photo inputs. */
export async function photo(page: Page, initial = "T") {
  const png = await page.evaluate<string>(`((letter) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 192;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Missing canvas context");
    ctx.fillStyle = letter === "M" ? "#406e69" : "#495caa";
    ctx.fillRect(0, 0, 192, 192);
    ctx.font = "bold 100px system-ui";
    ctx.fillStyle = "white";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(letter, 96, 98);
    return canvas.toDataURL();
  })(${JSON.stringify(initial)})`);
  const buffer = Buffer.from(png.slice(png.indexOf(",") + 1), "base64");
  return { name: "photo.png", mimeType: "image/png", buffer };
}

/** Saves from the unsaved-changes bar, as on Discord, and waits for it to go. */
export async function saveChanges(page: Page): Promise<void> {
  await button(page, "Enregistrer les modifications").click();
  await gone(page.getByText("Tu as des modifications non enregistrées."));
}

type Place = { page: Page; server: { origin: string } };

/** The space's sheet: every other space, and this one's settings. */
export async function openSpaces(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: /changer d’espace$/ }).click();
  const sheet = page.getByRole("dialog", { name: "Tes espaces" });
  await sheet.waitFor();
  return sheet;
}

/** Into the workspace, from wherever one is. */
export async function openWorkspace(page: Page): Promise<void> {
  const sheet = await openSpaces(page);
  await sheet.getByRole("button", { name: /^Maison/ }).click();
  await page.getByRole("button", { name: /^Espace Maison/ }).waitFor();
}

/** From the space's sheet to its settings, then a page of the list. */
export async function openWorkspaceSettings(
  world: Place,
  section: string,
  heading = section,
): Promise<void> {
  const { page } = world;
  await page.goto(world.server.origin);
  await openWorkspace(page);
  const sheet = await openSpaces(page);
  await sheet.getByRole("link", { name: "Réglages de cet espace" }).click();
  await page
    .getByRole("navigation", { name: "Réglages" })
    .getByRole("link", { name: section, exact: true })
    .click();
  await page.getByRole("heading", { name: heading, level: 1 }).waitFor();
}

const inSettings = (url: URL) => url.pathname.endsWith("/settings");

/** Back to the page the settings were opened from: they never stack in history. */
export async function closeSettings(page: Page): Promise<void> {
  for (
    let attempt = 0;
    attempt < 3 && inSettings(new URL(page.url()));
    attempt += 1
  ) {
    await page.goBack();
  }
  await page.waitForURL((url) => !inSettings(url));
}

/** Another conversation of this room or agent, from the whole list. */
export async function openSession(page: Page, title: RegExp): Promise<void> {
  await page.getByRole("button", { name: "Sessions", exact: true }).click();
  await page
    .getByRole("dialog", { name: /^Avec / })
    .getByRole("option", { name: title })
    .click();
}

/** Every agent one can reach, of all one's spaces. */
export async function openAgents(page: Page): Promise<void> {
  await page.goto(new URL("/agents", page.url()).href);
  await page.getByLabel("Rechercher un agent").waitFor();
}

/** From the list to an agent's settings. */
export async function openAgentPage(page: Page, name: string): Promise<void> {
  await openAgents(page);
  await page
    .getByRole("listitem")
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .click();
  await page.waitForURL(/\/agents\/[^/]+/);
}

/** From the list to the private conversation with an agent. */
export async function openPrivateTalk(page: Page, name: string): Promise<void> {
  await openAgents(page);
  await page
    .getByRole("button", { name: new RegExp(`^Message privé · ${name}`) })
    .click();
  await page.waitForURL(/\/t\//);
}

/** The column pins a few tools; the others are on the « Tous les outils » screen. */
export async function openTool(page: Page, name: string): Promise<void> {
  await page
    .getByRole("link", { name: "Tous les outils", exact: true })
    .click();
  await page.getByRole("link", { name, exact: true }).click();
}
