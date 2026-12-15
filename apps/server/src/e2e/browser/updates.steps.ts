import { agentAppearanceSchema, type InstanceUpdate } from "@felis/shared";
import type { Page, Route } from "playwright";
import { expect } from "vitest";
import { button, gone, sees, shot } from "./actions.ts";
import type { World } from "./world.ts";

const highlights = [
  {
    icon: "goal" as const,
    text: { fr: "Les agents travaillent jusqu’à ce qu’un goal soit atteint" },
  },
  {
    icon: "apps" as const,
    text: { fr: "Des applications React, avec leurs données" },
  },
];
const nox = {
  memberId: "nox",
  name: "Nox",
  appearance: agentAppearanceSchema.parse({ hue: 260, pattern: "solid" }),
};
const ready: InstanceUpdate = {
  current: "1.3.0",
  updatable: "yes",
  channel: "stable",
  auto: true,
  next: { version: "1.4.0", highlights },
  phase: "idle",
  working: [],
  othersWorking: 0,
  highlights: [],
  outcome: null,
};

/**
 * An instance and its next version. What replaces felis needs Docker, tried for
 * real apart (docs/tranches/23.md): here the pages meet each of its answers.
 */
async function playUpdates(page: Page) {
  const play = {
    state: ready,
    health: undefined as object | "gone" | undefined,
    asked: [] as string[],
    onAsk: (_asked: string) => {},
  };
  await page.route("**/api/updates**", async (route: Route) => {
    const request = route.request();
    if (play.health !== undefined) return route.abort();
    if (request.method() !== "GET") {
      const path = new URL(request.url()).pathname.replace("/api/updates/", "");
      const asked = `${request.method()} ${path} ${request.postData() ?? ""}`;
      play.asked.push(asked.trim());
      play.onAsk(asked);
    }
    return route.fulfill({ json: play.state });
  });
  await page.route("**/api/health", (route) =>
    play.health === undefined
      ? route.continue()
      : play.health === "gone"
        ? route.abort()
        : route.fulfill({ status: 503, json: play.health }),
  );
  return play;
}

const step = (page: Page, name: string) =>
  page.locator('[aria-current="step"]', { hasText: name }).waitFor();

/** Slice 23: found, waited for, installed, then the new version's page. */
export async function updatesTheInstance(world: World): Promise<void> {
  // Its own page: the requests refused during the restart are expected.
  const page = await world.desktop.newPage();
  const play = await playUpdates(page);
  await page.goto(world.server.origin);
  const open = page.getByRole("button", { name: "Mise à jour 1.4.0" });
  await open.click();
  await sees(page, "Des applications React, avec leurs données");
  await shot(page, "60-update-card");
  await button(page, "Plus tard").click();
  await gone(button(page, "Plus tard"));

  play.state = { ...ready, working: [nox] };
  await page.reload();
  await open.click();
  await sees(page, "Nox travaille");
  await shot(page, "61-update-agents");
  play.onAsk = () => {
    play.state = { ...play.state, phase: "waiting" };
  };
  await button(page, "Quand il a fini").click();
  await sees(page, "Après Nox");
  expect(play.asked).toEqual(['POST install {"when":"idle"}']);
  await shot(page, "62-update-waiting");

  play.state = { ...ready, phase: "installing" };
  await step(page, "Sauvegarde de tes données");
  play.health = { status: "updating", step: "install" };
  await step(page, "Installation");
  await shot(page, "63-update-installing");
  play.health = "gone";
  await step(page, "Redémarrage");
  play.state = {
    ...ready,
    current: "1.4.0",
    next: null,
    highlights,
    outcome: {
      version: "1.4.0",
      from: "1.3.0",
      at: new Date().toISOString(),
      ok: true,
      noSpace: false,
    },
  };
  const reloaded = page.waitForEvent("load");
  play.health = undefined;
  await reloaded;
  await sees(page, "Felis 1.4.0 est installé");
  await shot(page, "64-update-done");
  play.onAsk = () => {
    play.state = { ...play.state, outcome: null };
  };
  await page.getByRole("link", { name: "Nouveautés" }).click();
  await sees(page, "Nouveautés de la 1.4.0");
  play.asked.length = 0;
  play.onAsk = () => {
    play.state = { ...play.state, channel: "nightly" };
  };
  await button(page, "Nightly").click();
  await sees(page, "Les nouveautés en avance, avec un risque de bugs");
  expect(play.asked).toEqual(['PUT channel {"channel":"nightly"}']);
  await shot(page, "65-update-settings");
  await page.close();
}

/** Slice 23: on a phone, a version that did not start, tried again. */
export async function retriesAFailedUpdate(world: World): Promise<void> {
  const page = await world.desktop.newPage();
  await page.setViewportSize({ width: 390, height: 800 });
  const play = await playUpdates(page);
  const at = new Date().toISOString();
  const outcome = {
    version: "1.4.0",
    from: "1.3.0",
    at,
    ok: false,
    noSpace: false,
  };
  play.state = { ...ready, next: null, outcome };
  await page.goto(world.server.origin);
  await sees(page, "Felis est revenu à la version 1.3.0.");
  await shot(page, "66-update-failed-phone");
  play.onAsk = (asked) => {
    play.state = {
      ...ready,
      outcome: asked.includes("check") ? outcome : null,
    };
  };
  await button(page, "Réessayer").click();
  await expect
    .poll(() => play.asked)
    .toEqual(["POST check {}", 'POST install {"when":"now"}']);
  await page.getByRole("button", { name: "Mise à jour 1.4.0" }).click();
  await sees(page, "Des applications React, avec leurs données");
  await shot(page, "67-update-phone");
  await button(page, "Plus tard").click();
  await gone(button(page, "Plus tard"));
  await page.close();
}
