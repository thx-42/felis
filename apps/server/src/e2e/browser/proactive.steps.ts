import type { Page } from "playwright";
import {
  answered,
  button,
  openAgentsSpace,
  openWorkspaceSettings,
  picks,
  sees,
  shot,
  write,
} from "./actions.ts";
import type { World } from "./world.ts";

/** The graph Minou drafts: hourly, a review that may stay silent, a message. */
const draft = {
  name: "Surveillance du disque",
  description:
    "Toutes les heures, Pixel relit l’état du disque et ne parle que s’il dépasse 85 %.",
  graph: {
    nodes: [
      { id: "hourly", type: "schedule", config: { cron: "0 * * * *" } },
      {
        id: "review",
        type: "agent",
        config: {
          agent: "pixel",
          input: "{{ hourly.time }}",
          instructions: "Préviens au-delà de 85 %.",
        },
      },
      {
        id: "tell",
        type: "message",
        config: {
          agent: "pixel",
          destination: { kind: "dm", human: "theo" },
          text: "{{ review.reply }}",
        },
      },
    ],
    edges: [
      { from: "hourly", to: "review" },
      { from: "review", to: "tell" },
    ],
    comments: [{ id: "seuil", text: "Seuil : 85 %." }],
    groups: [
      { id: "collecte", label: "Collecte", nodes: ["hourly", "review"] },
    ],
  },
};

/** The draft id the tool answered with, as the model would read it back. */
function proposalOf(body: string) {
  const id = /(?:Brouillon|Draft) (\S+) /.exec(body)?.[1] ?? "";
  return { name: "propose_workflow", input: { proposalId: id } };
}

/**
 * Pixel answers through the scripted provider: by now Minou talks through
 * ChatGPT (slice 3), which the script does not drive.
 */
async function createPixel(world: World): Promise<void> {
  const { page } = world;
  const headers = { origin: world.server.origin };
  const me = (await (
    await page.request.get(`${world.server.origin}/api/me`)
  ).json()) as {
    workspaces: { id: string }[];
  };
  const ws = me.workspaces[0]?.id ?? "";
  const listed = (await (
    await page.request.get(
      `${world.server.origin}/api/workspaces/${ws}/providers`,
    )
  ).json()) as { name: string; preset: string }[];
  const demo = listed.find((entry) => entry.preset === "openai-compatible");
  const created = await page.request.post(
    `${world.server.origin}/api/workspaces/${ws}/agents`,
    {
      headers,
      data: {
        handle: "pixel",
        name: "Pixel",
        description: "Veille sur le serveur.",
        appearance: { hue: 195, pattern: "solid" },
        provider: demo?.name ?? "",
        model: "demo",
        body: "Tu es Pixel.",
      },
    },
  );
  if (!created.ok()) throw new Error(`Pixel not created: ${created.status()}`);
}

async function openPixel(page: Page): Promise<void> {
  await openAgentsSpace(page);
  await page.getByLabel("Rechercher un agent").fill("pix");
  await button(page, "Message privé").click();
  await page.waitForURL(/\/t\//);
}

/** Tranche 5, 8: Minou builds the workflow, Teo previews then accepts it. */
export async function acceptsAWorkflow(world: World): Promise<void> {
  const { page, fake } = world;
  await createPixel(world);
  await page.goto(world.server.origin);
  await openPixel(page);
  fake.queue(
    { chunks: [], tool: { name: "draft_workflow", input: draft } },
    // The words and the card in one turn: the card ends it.
    {
      chunks: ["Voici le workflow : regarde-le avant de l’accepter."],
      toolFrom: proposalOf,
    },
  );
  await write(
    page,
    "Surveille l’espace disque toutes les heures, préviens-moi au-delà de 85 %.",
  );
  await answered(page, "Voici le workflow");
  await page.getByRole("heading", { name: "Surveillance du disque" }).waitFor();
  await button(page, "Prévisualiser").click();
  const preview = page.getByRole("dialog");
  await preview.getByText("Horaire").first().waitFor();
  await preview.getByText("Seuil : 85 %.").waitFor();
  await preview.getByText("Collecte").waitFor();
  await shot(page, "50-workflow-preview");
  await preview.getByRole("button", { name: "Accepter", exact: true }).click();
  await sees(page, /le workflow est actif\./);
}

/** Tranche 5, 1: launched by hand from the Workflows page; the run shows each step. */
export async function launchesTheWorkflow(world: World): Promise<void> {
  const { page, fake } = world;
  await page.goto(world.server.origin);
  await page.getByRole("link", { name: "Workflows", exact: true }).click();
  await page.getByRole("link", { name: "Surveillance du disque" }).waitFor();
  await page.getByText("Seuil : 85 %.").waitFor();
  await shot(page, "51-workflows-page");
  fake.queue({ chunks: ["Disque à 91 % : il faut faire de la place."] });
  await button(page, "▶ Lancer").click();
  await page.getByRole("button", { name: /^Exécutions/ }).click();
  await page
    .getByRole("cell", { name: /Disque à 91 %/ })
    .first()
    .waitFor({ timeout: 20_000 });
  await shot(page, "52-workflow-run");
}

/** Tranche 5, 11, 7 and 4: the org chart and its groups, then Pixel's heartbeat. */
export async function organizesTheAgents(world: World): Promise<void> {
  const { page } = world;
  await page.goto(world.server.origin);
  // The Team space opens on its org chart; « Entre agents » is its other tab.
  await page.getByRole("link", { name: "Équipe", exact: true }).click();
  const chart = page.locator(".org-canvas");
  const pixel = chart.getByRole("button", { name: /^Pixel/ }).first();
  const loose = page.getByRole("region", { name: "Sans place" });
  // Out of the hierarchy first: the tray's corner, its middle may hold a card.
  await pixel.dragTo(loose, { targetPosition: { x: 20, y: 20 } });
  await loose.getByRole("button", { name: /^Pixel/ }).waitFor();
  // A group, named in its settings beside the frame.
  await button(page, "+ Groupe").click();
  await page.getByLabel("Nom", { exact: true }).fill("Recherche");
  await page.getByLabel("Nom", { exact: true }).press("Enter");
  // The frame holds the group's title, its only button by the group's name.
  const frame = chart.locator(".org-group").filter({
    has: page.getByRole("button", { name: /^Recherche\b/ }),
  });
  await frame.waitFor();
  await shot(page, "52-org-group");
  await button(page, "Fermer").first().click();
  // Dropped into the empty frame, Pixel becomes its chief.
  await loose.getByRole("button", { name: /^Pixel/ }).dragTo(frame);
  await frame.getByRole("button", { name: /^Pixel/ }).waitFor();
  await shot(page, "53-org-chart");
  await frame.getByRole("button", { name: /^Pixel/ }).click();
  await page.getByLabel(/Heartbeat/).check();
  await button(page, "Enregistrer").click();
  await button(page, "Enregistré").waitFor();
  await page.getByRole("link", { name: "Entre agents", exact: true }).click();
  await sees(page, /Aucun échange entre agents/);
  await page.getByRole("link", { name: "Agenda", exact: true }).click();
  await page.getByRole("switch", { name: "Automatismes" }).waitFor();
  const automations = page
    .getByRole("button", { name: /automatismes?$/ })
    .first();
  await automations.click();
  await page
    .getByTitle(/Surveillance du disque/)
    .first()
    .waitFor();
  await page.keyboard.press("Escape");
  await automations.waitFor();
  await shot(page, "54-agenda");
  await writesAnEvent(world);
}

/** Tranche 9, 4: an event written by hand, next week, for Pixel. */
async function writesAnEvent(world: World): Promise<void> {
  const { page } = world;
  await button(page, "Semaine suivante").click();
  await page
    .getByRole("button", { name: /^Ajouter un événement le / })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: "Nouvel événement" });
  await dialog.getByLabel("Titre").fill("Revue des voyages");
  await dialog.getByLabel("Description").fill("Fais le point sur la Corée.");
  await picks(dialog, "Récurrence", /^Toutes les semaines/);
  await dialog.getByRole("button", { name: /^Agent concerné/ }).click();
  await page.getByRole("menuitemradio", { name: /^Pixel/ }).click();
  await shot(page, "56-event-form");
  await dialog.getByRole("button", { name: "Créer" }).click();
  await page.getByRole("button", { name: /Revue des voyages/ }).waitFor();
  await shot(page, "57-agenda-event");
  await button(page, "Mois").click();
  await page
    .getByRole("button", { name: /Revue des voyages/ })
    .first()
    .waitFor();
  await shot(page, "57-agenda-month");
}

/** Tranche 5, 3: a webhook sensor, its secret shown once; notifications offered. */
export async function addsASensor(world: World): Promise<void> {
  const { page } = world;
  await openWorkspaceSettings(world, "Capteurs");
  // Each kind has its tile; the webhook's opens the form on that kind.
  await page
    .getByRole("button", { name: /^Webhook/ })
    .first()
    .click();
  await page
    .getByLabel("Nom", { exact: true })
    .first()
    .fill("Formulaire du site");
  await button(page, "Ajouter").first().click();
  await sees(page, "À copier maintenant : le secret ne sera plus affiché.");
  await sees(page, "Formulaire du site");
  await page.goto(`${world.server.origin}/settings?section=notifications`);
  await sees(page, "Messages privés et demandes d’approbation");
  await shot(page, "55-sensors");
}
