import type { Page } from "playwright";
import {
  answered,
  button,
  openPrivateTalk,
  openTool,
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

/** Tranche 5, 8: Minou builds the workflow, Teo previews then accepts it. */
export async function acceptsAWorkflow(world: World): Promise<void> {
  const { page, fake } = world;
  await createPixel(world);
  await page.goto(world.server.origin);
  await openPrivateTalk(page, "Pixel");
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
  await sees(page, /l’automatisme est actif\./);
}

/** Tranche 5, 1: launched by hand from the Workflows page; the run shows each step. */
export async function launchesTheWorkflow(world: World): Promise<void> {
  const { page, fake } = world;
  await page.goto(world.server.origin);
  await openTool(page, "Automatismes");
  await page.getByRole("switch", { name: "Surveillance du disque" }).waitFor();
  await shot(page, "51-workflows-page");
  await page.getByRole("link", { name: "Modifier", exact: true }).click();
  await sees(page, "Toutes les heures");
  await shot(page, "51b-workflow-phrase");
  await button(page, "Canevas").click();
  await page.getByText("Seuil : 85 %.").waitFor();
  fake.queue({ chunks: ["Disque à 91 % : il faut faire de la place."] });
  await button(page, "Lancer").click();
  await button(page, "Passages").click();
  await page
    .getByRole("dialog", { name: "Passages" })
    .getByText(/Disque à 91 %/)
    .first()
    .waitFor({ timeout: 20_000 });
  await shot(page, "52-workflow-run");
}

/** Deleted from its card, once confirmed: the list no longer has it. */
export async function deletesTheWorkflow(world: World): Promise<void> {
  const { page } = world;
  await page.goto(world.server.origin);
  await openTool(page, "Automatismes");
  await button(page, "Supprimer « Surveillance du disque »").click();
  const dialog = page.getByRole("dialog", { name: /^Supprimer « Surv/ });
  await button(dialog, "Supprimer").click();
  await page
    .getByRole("switch", { name: "Surveillance du disque" })
    .waitFor({ state: "detached" });
}

/** A group: its first agent leads it; another joins by a drop, then leaves. */
async function makesAGroup(page: Page): Promise<void> {
  const loose = page.getByRole("region", { name: "Sans groupe" });
  await button(page, "Nouveau groupe").click();
  const dialog = page.getByRole("dialog", { name: "Nouveau groupe" });
  await dialog.getByLabel("Nom du groupe").fill("Recherche");
  await button(dialog, "Ajouter Pixel").click();
  await button(dialog, "Pixel, chef").waitFor();
  await shot(page, "52-org-group");
  await button(dialog, "Créer le groupe").click();
  const card = page.getByRole("button", { name: /^Recherche\b/ });
  await card.getByText("Pixel, chef").waitFor();
  await loose.getByRole("button", { name: /^Minou Chef/ }).dragTo(card);
  await card.getByText("Pixel dirige Minou Chef").waitFor();
  await shot(page, "53-org-chart");
  await card.click();
  const sheet = page.getByRole("dialog", { name: "Recherche" });
  await button(sheet, "Minou Chef").click();
  await button(sheet, "Retirer").click();
  await button(sheet, "Ajouter Minou Chef").waitFor();
  await button(sheet, "Pixel, chef").click();
  await button(sheet, "Sa place").click();
}

/** Tranche 5, 11, 7 and 4: the team and its groups, then Pixel's rounds. */
export async function organizesTheAgents(world: World): Promise<void> {
  const { page } = world;
  await page.goto(world.server.origin);
  await openTool(page, "Équipe");
  await makesAGroup(page);
  const agent = page.getByRole("dialog", { name: "Pixel" });
  const rounds = agent.getByRole("switch", { name: "Passe voir de lui-même" });
  await rounds.click();
  await agent.getByLabel("Toutes les (minutes)").waitFor();
  await button(agent, "Fermer").click();
  await page.getByRole("tab", { name: "Entre agents" }).click();
  await sees(page, /Aucun échange entre agents/);
  await page.getByRole("link", { name: "Agenda", exact: true }).click();
  const automations = page.getByRole("switch", {
    name: "Montrer les automatismes",
  });
  await automations.click();
  await page
    .getByRole("button", { name: /Surveillance du disque/ })
    .first()
    .waitFor();
  await shot(page, "54-agenda");
  await automations.click();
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
  await page.getByRole("tab", { name: "Mois" }).click();
  await sees(page, "Revue des voyages");
  await shot(page, "57-agenda-month");
}

/** Tranche 5, 3: a webhook sensor, its secret shown once; notifications offered. */
export async function addsASensor(world: World): Promise<void> {
  const { page } = world;
  await openWorkspaceSettings(world, "E-mails et agendas");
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
