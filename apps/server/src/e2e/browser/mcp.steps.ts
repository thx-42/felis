import type { Page } from "playwright";
import { expect } from "vitest";
import { startMcpHttpServer } from "../../mcp/testing/http-server.ts";
import { startMcpOAuthServer } from "../../mcp/testing/oauth-server.ts";
import {
  answered,
  button,
  closeSettings,
  openPrivateTalk,
  openWorkspaceSettings,
  picks,
  sees,
  shot,
  write,
} from "./actions.ts";
import type { World } from "./world.ts";

const token = "secret-1";

async function openMcp(world: World): Promise<void> {
  await openWorkspaceSettings(world, "Applications");
  await sees(world.page, "Serveurs connectés");
}

/** A server's line, once it answers; a press unfolds what it holds. */
const connected = (page: Page, title: string) =>
  page.getByRole("button", { name: new RegExp(`${title}.*Connecté`, "s") });

/** Slice 4, 1: the officials, and a registry entry that prefills the form. */
export async function browsesTheCatalog(world: World): Promise<void> {
  const { page } = world;
  await openMcp(world);
  for (const name of ["GitHub", "Google Workspace", "Notion", "Linear"]) {
    await sees(page, name);
  }
  await page.getByRole("searchbox", { name: /serveur MCP/ }).fill("météo");
  await sees(page, "Prévisions à trois jours");
  await sees(page, "Non vérifié");
  await shot(page, "t4-01-catalog");
  await button(page, "Installer").click();
  await page.locator("#mcp-custom-url").waitFor();
  expect(await page.locator("#mcp-custom-url").inputValue()).toBe(
    "https://meteo.exemple.fr/mcp",
  );
}

/** Slice 4, 3: a remote server with a header, tested then added. */
export async function addsAHeaderServer(world: World): Promise<void> {
  const { page } = world;
  const server = await startMcpHttpServer();
  world.cleanups.push(server.close);
  await openMcp(world);
  await page.getByRole("tab", { name: "Personnalisé" }).click();
  await page.locator("#mcp-custom-title").fill("Echo");
  await page.locator("#mcp-custom-url").fill(server.url);
  await picks(page, "Authentification", /^En-tête/);
  await page.locator("#mcp-custom-header-name").fill("Authorization");
  await page.locator("#mcp-custom-header-value").fill(`Bearer ${token}`);
  await button(page, "Tester la connexion").click();
  await sees(page, "✓ 1 outil trouvé");
  await shot(page, "t4-02-custom");
  await button(page, "Ajouter").click();
  await connected(page, "Echo").waitFor();
  expect(await page.content()).not.toContain(token);
}

/** Slice 4, 2: "Connecter", the service's page, and back to a connected card. */
export async function connectsWithOauth(world: World): Promise<void> {
  const { page } = world;
  const server = await startMcpOAuthServer();
  world.cleanups.push(server.close);
  await openMcp(world);
  await page.getByRole("tab", { name: "Personnalisé" }).click();
  await page.locator("#mcp-custom-title").fill("Carnet");
  await page.locator("#mcp-custom-url").fill(server.url);
  await picks(page, "Authentification", /OAuth/);
  // Adding goes straight to the service's sign-in, and back.
  await button(page, "Ajouter").click();
  await sees(page, /est connecté\./);
  await connected(page, "Carnet").waitFor();
  expect(server.issued()).toBeGreaterThan(0);
  await shot(page, "t4-03-oauth");
}

/** Slice 4, 4: a pasted `mcpServers` block, its secret put in the vault. */
export async function importsABlock(world: World): Promise<void> {
  const { page } = world;
  await openMcp(world);
  await page.getByRole("tab", { name: "Importer" }).click();
  await page.locator("#mcp-import-json").fill(
    JSON.stringify({
      mcpServers: {
        agenda: {
          url: "https://agenda.invalid/mcp",
          headers: { Authorization: "Bearer secret-agenda" },
        },
      },
    }),
  );
  await button(page, "Analyser").click();
  await sees(page, "1 serveur détecté · 1 secret à ranger dans le coffre");
  await shot(page, "t4-04-import");
  await button(page, "Importer la sélection").click();
  await sees(page, "1 serveur importé");
  expect(await page.content()).not.toContain("secret-agenda");
}

/** Slice 4, 5-6: the server is the agent's as soon as added; its tool runs. */
export async function lendsAServerToTheAgent(world: World): Promise<void> {
  const { page, fake } = world;
  await openMcp(world);
  await connected(page, "Echo").click();
  const echo = page.getByRole("group", { name: "Echo", exact: true });
  const give = echo.getByRole("checkbox", { name: /^Donner Echo à Minou/ });
  await expect.poll(() => give.isChecked()).toBe(true);
  await echo.getByRole("button", { name: "1 outil" }).click();
  await echo.getByRole("button", { name: /^Permission de echo/ }).waitFor();
  await shot(page, "t4-05-access");
  await picks(echo, "Permission de echo", /^Demander/);
  await echo
    .getByRole("button", { name: "Permission de echo : Demander" })
    .waitFor();
  await closeSettings(page);

  await openPrivateTalk(page, "Minou Chef");
  fake.queue(
    { chunks: [], tool: { name: "echo__echo", input: { text: "coucou" } } },
    { chunks: ["L’écho répond."] },
  );
  await write(page, "Essaie l’écho.");
  await button(page, "Autoriser").waitFor();
  const explanation = page.getByPlaceholder("Ou explique pourquoi tu refuses…");
  expect(await explanation.isVisible()).toBe(false);
  await page
    .getByText("Minou Chef demande à utiliser Echo", { exact: true })
    .waitFor();
  await shot(page, "approval");
  const viewport = page.viewportSize();
  if (viewport) {
    await page.setViewportSize({ width: 390, height: 844 });
    await shot(page, "phone-approval");
    await page.setViewportSize(viewport);
  }
  await page.getByText("Voir les paramètres", { exact: true }).click();
  await page.getByText("coucou", { exact: true }).first().waitFor();
  await page.getByText("Expliquer mon refus", { exact: true }).click();
  await explanation.waitFor();
  await button(page, "Autoriser").click();
  await answered(page, "L’écho répond.");
  expect(fake.calls.at(-1)?.body).toContain("coucou");
  const line = page.locator("summary", { hasText: "Utilise" }).last();
  await line.waitFor();
  // The thread follows the answer, though pages above it grow after loading.
  const height = page.viewportSize()?.height ?? 0;
  await expect
    .poll(async () => {
      const box = await line.boundingBox();
      return box !== null && box.y + box.height < height;
    })
    .toBe(true);
  await shot(page, "t4-06-chat");
  await line.click();
  await shot(page, "t4-07-tool-line");
}

/** The agent prepares a server itself; the human types the key and accepts. */
export async function acceptsAProposedServer(world: World): Promise<void> {
  const { page, fake } = world;
  const server = await startMcpHttpServer();
  world.cleanups.push(server.close);
  fake.queue(
    {
      chunks: [],
      tool: {
        name: "propose_mcp_server",
        input: {
          title: "Radio",
          reason: "Pour t’annoncer ce qui passe.",
          remote: {
            url: server.url,
            auth: "header",
            header: {
              name: "Authorization",
              prefix: "Bearer ",
              label: "Clé Radio",
            },
          },
          guide: "1. Ouvre ton compte Radio.\n2. Copie la clé.",
        },
      },
    },
    { chunks: ["Radio est branchée, on essaie ?"] },
  );
  await write(page, "Branche la radio.");
  await page.getByLabel("Clé Radio").fill(token);
  await shot(page, "t4-08-proposal");
  await button(page, "Ajouter").click();
  await answered(page, "Radio est branchée, on essaie ?");
  await sees(page, "Connecté");
  await shot(page, "t4-09-proposal-added");
  expect(await page.content()).not.toContain(token);
}
