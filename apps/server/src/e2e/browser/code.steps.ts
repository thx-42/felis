import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  machinesSchema,
  projectsSchema,
  projectThreadSchema,
} from "@felis/shared";
import type { Page } from "playwright";
import { expect, test } from "vitest";
import { initRepository, sh } from "../../api/project-git-testing.ts";
import { waitFor } from "../harness.ts";
import { button, gone, openWorkspace, sees, shot } from "./actions.ts";
import { startTestSpawner, type TestSpawner } from "./test-spawner.ts";
import type { World } from "./world.ts";

/** The workspace and project of the code space's address. */
function idsOf(page: Page): { workspaceId: string; projectId: string } {
  const [, workspaceId = ""] = /\/w\/([^/]+)\/code/.exec(page.url()) ?? [];
  const projectId = new URL(page.url()).searchParams.get("project") ?? "";
  return { workspaceId, projectId };
}

/** The server restarts with a spawner; the test one joins and the machine comes online. */
async function startsTheMachine(world: World): Promise<TestSpawner> {
  const tokenFile = join(world.dataDir, "spawner.token");
  await world.restart(undefined, { FELIS_SPAWNER_TOKEN_FILE: tokenFile });
  const spawner = await startTestSpawner({
    url: `ws://127.0.0.1:${world.server.port}/spawner`,
    tokenFile,
  });
  world.cleanups.push(spawner.close);
  const { origin } = world.server;
  // The machine is read again every 15 s: the first reading found no spawner yet.
  await waitFor(
    async () => {
      const response = await world.page.request.get(
        `${origin}/api/instance/machines`,
      );
      const { machines } = machinesSchema.parse(await response.json());
      const local = machines.find((machine) => machine.id === "local");
      if (local?.state !== "online") throw new Error("Ce serveur est éteint");
    },
    "the local machine is online",
    25_000,
  );
  return spawner;
}

/** Its line on the code page: it opens the project. */
const projectLine = (page: Page) =>
  page.getByRole("button", { name: /^kumo-web/ });

/** From a project, which takes the whole screen, to the list of them all. */
async function backToCode(page: Page): Promise<void> {
  await page.getByLabel("Retour", { exact: true }).click();
  await projectLine(page).waitFor();
}

/** « kumo-web », empty, created from the Projects space and turned on. */
async function createsTheProject(world: World): Promise<void> {
  const { page } = world;
  await page.goto(world.server.origin);
  // Maison, where Pixel lives: the last steps left the page in another workspace.
  await openWorkspace(page);
  // The code space opens on the list of the projects (D-218).
  await page.getByRole("link", { name: "Code", exact: true }).click();
  await button(page, "Nouveau projet").click();
  const dialog = page.getByRole("dialog", { name: "Nouveau projet" });
  await dialog.getByRole("textbox", { name: "Nom" }).fill("kumo-web");
  await button(dialog, "Créer le projet").click();
  await dialog.waitFor({ state: "detached" });
  await shot(page, "80-code-projects");
  await projectLine(page).click();
  await page.getByRole("heading", { name: "Le projet dort" }).waitFor();
  await shot(page, "code-asleep");
  await button(page, "Allumer").click();
  await gone(page.getByRole("heading", { name: "Le projet dort" }));
  await backToCode(page);
  await projectLine(page).getByText("En ligne").waitFor();
}

/** What a human would have typed in the terminal, which needs a container: files, then a first commit. */
async function seedsTheFolder(dir: string): Promise<void> {
  await mkdir(join(dir, "src"));
  await writeFile(join(dir, "README.md"), "# kumo-web\n\nLe site de Kumo.\n");
  await writeFile(join(dir, "src/app.ts"), "export const greeting = 1;\n");
  // The server runs its own `git init` as the project starts: the two may meet
  // while Git copies its templates, so the repository is made again until one
  // of them holds. A failed try is noise; the repository is what is checked.
  const made = await sh(
    dir,
    `for try in 1 2 3 4 5 6 7 8; do (${initRepository}) 2>/dev/null && break; sleep 0.5; done; git rev-parse --git-dir`,
  );
  expect(made.stderr).toBe("");
  expect(made.exitCode).toBe(0);
  // A session in a branch of its own starts from a commit (D-172).
  const committed = await sh(
    dir,
    "git add -A && git -c user.name=teo -c user.email=teo@example.test commit -qm 'Premier jet du site'",
  );
  expect(committed.stderr).toBe("");
  expect(committed.exitCode).toBe(0);
}

/** The run command changed, and Pixel (on the fake provider) given the Modification right. */
async function setsTheProject(world: World): Promise<void> {
  const { page } = world;
  await button(page, "Actions du projet").click();
  await page.getByRole("menuitem", { name: "Réglages", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "kumo-web" });
  await dialog
    .getByRole("textbox", { name: "Commande de lancement" })
    .fill("npm run dev -- --port 4000");
  const pixel = dialog.getByRole("group", { name: "Pixel" });
  await button(pixel, "Modification").click();
  await pixel
    .getByRole("button", { name: "Modification", pressed: true })
    .waitFor();
  await shot(page, "84-code-settings");
  await button(dialog, "Enregistrer").click();
  await dialog.waitFor({ state: "detached" });
  const [, workspaceId = ""] = /\/w\/([^/]+)\//.exec(page.url()) ?? [];
  const response = await page.request.get(
    `${world.server.origin}/api/workspaces/${workspaceId}/projects`,
  );
  const { projects } = projectsSchema.parse(await response.json());
  expect(projects.find((entry) => entry.name === "kumo-web")?.runCommand).toBe(
    "npm run dev -- --port 4000",
  );
}

/** A project opens on its figures, and its conversation is one click away. */
async function opensTheCodeSpace(world: World): Promise<void> {
  const { page } = world;
  await projectLine(page).click();
  await page.waitForURL(/\/w\/[^/]+\/code\?project=/);
  await sees(page, "apparaîtra ici après la première session");
  await shot(page, "80b-code-overview");
  await page.getByRole("button", { name: /^Explorer le code/ }).click();
  const draft = page.getByRole("textbox", { name: "Message à envoyer" });
  await draft.waitFor();
  expect(await draft.inputValue()).toContain("Explorer le code");
  await page.goBack();
  await sees(page, "apparaîtra ici après la première session");
  await button(page, "Conversation du projet").click();
  await page.waitForURL(/view=chat/);
  await shot(page, "81-code-space");
}

/** Pixel, now in the project, answers in its conversation, told the branch and the README. */
async function talksInTheProject(world: World): Promise<void> {
  const { page, fake } = world;
  const composer = page.getByRole("textbox", { name: /^Écrire à / });
  await composer.fill("Dis-moi où en est le site @pix");
  await page.getByRole("option", { name: /@pixel/ }).waitFor();
  await composer.press("Enter");
  expect(await composer.inputValue()).toBe("Dis-moi où en est le site @pixel ");
  fake.queue({ chunks: ["Le premier jet est validé."], for: "où en est" });
  await composer.press("Enter");
  await sees(page, "Le premier jet est validé.");
  const sent =
    fake.calls.findLast((call) => call.body?.includes("où en est"))?.body ?? "";
  expect(sent).toContain("main");
  expect(sent).toContain("Le site de Kumo.");
  expect(sent).toContain("npm run dev -- --port 4000");
  await shot(page, "85-code-conversation");
}

/** A session in its own branch: Pixel answers in it without being mentioned. */
async function startsASession(world: World): Promise<void> {
  const { page, fake } = world;
  await button(page, "Nouvelle conversation dans kumo-web").click();
  await page.waitForURL(/view=new/);
  const draft = page.getByRole("textbox", { name: "Message à envoyer" });
  // Who answers and where it works are chosen in menus under the field.
  await button(page, "Branche : Nouvelle branche").waitFor();
  await page.getByRole("button", { name: /^Qui répond/ }).waitFor();
  fake.queue({ chunks: ["Session ouverte, je m'y mets."], for: "Commence" });
  await shot(page, "86a-code-new-session");
  // The « + » offers a file from the computer, and the project's recent ones.
  await page.getByRole("button", { name: "Ajouter" }).click();
  await page.getByRole("menuitem", { name: "Image ou fichier…" }).waitFor();
  await page.keyboard.press("Escape");
  await draft.fill("Commence par la page de réservation.");
  await draft.press("Enter");
  await page.waitForURL(/session=/);
  await page
    .getByRole("button", { name: /Commence par la page/ })
    .first()
    .waitFor();
  await sees(page, "Session ouverte, je m'y mets.");
  // The first call holding it is the turn; naming the session comes after.
  const sent =
    fake.calls.find((call) => call.body?.includes("Commence par"))?.body ?? "";
  expect(sent).toContain(".felis/sessions/");
  await shot(page, "86-code-session");
}

/** The panes are the human's: a tool opens beside the conversation, and goes away. */
async function cutsThePanes(world: World): Promise<void> {
  const { page } = world;
  const tools = button(page, "Ouvrir");
  const pick = async (name: string) => {
    await tools.click();
    await page.getByRole("menuitemcheckbox", { name }).click();
  };
  await pick("Terminal");
  await pick("Navigateur");
  const panes = page.locator("[data-pane]");
  await expect.poll(() => panes.count()).toBe(3);
  await shot(page, "88-code-panes");
  // Each one keeps at least its minimum size, however many are open.
  for (const box of await panes.all()) {
    const size = await box.boundingBox();
    expect(size?.width).toBeGreaterThanOrEqual(340);
    expect(size?.height).toBeGreaterThanOrEqual(220);
  }
  await pick("Navigateur");
  await pick("Terminal");
  await expect.poll(() => panes.count()).toBe(1);
}

/** The conversation's own address (a notification, a copied link) opens the code space. */
async function opensTheThreadByItsAddress(world: World): Promise<void> {
  const { page } = world;
  const { origin } = world.server;
  const { workspaceId, projectId } = idsOf(page);
  const opened = await page.request.post(
    `${origin}/api/workspaces/${workspaceId}/projects/${projectId}/thread`,
    { headers: { origin }, data: {} },
  );
  const { threadId } = projectThreadSchema.parse(await opened.json());
  await page.goto(`${origin}/w/${workspaceId}/t/${threadId}`);
  await page.waitForURL(
    new RegExp(`/w/${workspaceId}/code\\?project=${projectId}`),
  );
  await sees(page, "Le premier jet est validé.");
}

/** After a few exchanges, the project's page has days to show. */
async function showsTheProjectsDays(world: World): Promise<void> {
  const { page } = world;
  const { workspaceId, projectId } = idsOf(page);
  await page.goto(
    `${world.server.origin}/w/${workspaceId}/code?project=${projectId}`,
  );
  await sees(page, "Jour par jour, sur 6 mois");
  await page.getByRole("button", { name: "Tours d’agent" }).click();
  await shot(page, "87-code-overview-days");
}

/** Tranche 14: the code mode, on a test spawner whose project is a temporary folder. */
export function codeSteps(world: () => World): void {
  let spawner: TestSpawner;
  test("slice 14. a machine joins: the test spawner", async () => {
    spawner = await startsTheMachine(world());
  });
  test("slice 14a. kumo-web created empty and turned on", () =>
    createsTheProject(world()));
  test("slice 14b. the folder is a repository with a first commit", () =>
    seedsTheFolder(spawner.dir));
  test("slice 14. run command and an agent's right", () =>
    setsTheProject(world()));
  test("slice 17. the code space opens on the project's conversation", async () => {
    await opensTheCodeSpace(world());
    await talksInTheProject(world());
  });
  test("slice 17. a session in its own branch, and the conversation's address", async () => {
    await startsASession(world());
    await cutsThePanes(world());
    await opensTheThreadByItsAddress(world());
  });
  test("slice 17. the project's page shows its days", () =>
    showsTheProjectsDays(world()));
}
