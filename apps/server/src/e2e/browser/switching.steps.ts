import { z } from "@felis/shared";
import type { Page } from "playwright";
import { expect } from "vitest";
import { conversation, openSpaces } from "./actions.ts";
import type { World } from "./world.ts";

/** What someone sees of the page at one frame. */
const sceneSchema = z.object({
  workspace: z.string(),
  /** Which element holds the messages: another number, and it was rebuilt. */
  conversation: z.number(),
  loading: z.string(),
  messages: z.number(),
  top: z.number(),
  /** How far the messages are from their end. */
  below: z.number(),
  composer: z.number(),
});

/** Runs in the page: writes down each frame until `scenes` reads them. */
const film = `(() => {
  window.filmed = [];
  const seen = new Map();
  const top = (node) => Math.round(node?.getBoundingClientRect().top ?? -1);
  const shoot = () => {
    const list = document.querySelector('section[aria-label^="Messages de"]');
    if (!seen.has(list)) seen.set(list, seen.size);
    window.filmed.push({
      workspace: document.querySelector(".m-spc .m-nmw")?.textContent ?? "",
      conversation: seen.get(list),
      // Only the visible text counts: the phone's page is there, hidden.
      loading: /(Ouverture|Chargement).*…/.exec(document.body.innerText)?.[0] ?? "",
      messages: list?.querySelectorAll("li").length ?? 0,
      top: top(list),
      below: list
        ? Math.round(list.scrollHeight - list.scrollTop - list.clientHeight)
        : -1,
      composer: top(document.querySelector("textarea")),
    });
    requestAnimationFrame(shoot);
  };
  shoot();
})()`;

/** What changed on screen since the last call, frame after frame. */
async function scenes(page: Page) {
  // Every request has had its time.
  await page.waitForTimeout(700);
  const frames = z
    .array(sceneSchema)
    .parse(await page.evaluate("window.filmed.splice(0)"));
  return frames.filter(
    (frame, index) =>
      JSON.stringify(frame) !== JSON.stringify(frames[index - 1]),
  );
}

/** A workspace with a conversation longer than the screen. */
async function fills(world: World, name: string): Promise<void> {
  const { page } = world;
  const { origin } = world.server;
  const call = async (path: string, data?: object) => {
    const url = `${origin}/api${path}`;
    const response = await (data === undefined
      ? page.request.get(url)
      : page.request.post(url, { data, headers: { origin } }));
    expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
    return response.json();
  };
  const look = { icon: "", locale: "fr", timezone: "Europe/Paris" };
  const { id } = await call("/workspaces", { name, ...look });
  const { rooms } = await call(`/workspaces/${id}/sidebar`);
  for (let index = 1; index <= 20; index += 1) {
    const bodyMd = `${name} ${index}\n\n- un\n- deux`;
    await call(`/threads/${rooms[0].mainThreadId}/messages`, { bodyMd });
  }
}

/** From a workspace to another: one scene, then the next, nothing between. */
export async function switchesWithoutFlicker(world: World): Promise<void> {
  const { page } = world;
  const goes = async (name: string) => {
    const sheet = await openSpaces(page);
    await sheet.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  };
  const shows = (text: string) =>
    conversation(page).getByText(text, { exact: true }).waitFor();
  await fills(world, "Atelier");
  await fills(world, "Bureau");
  // A server a little far away: what loads in the open has time to show.
  await page.route(/\/api\/(?!.*events)/, async (route) => {
    await new Promise((done) => setTimeout(done, 80));
    await route.continue();
  });
  await page.goto(world.server.origin);
  await goes("Atelier");
  await shows("Atelier 20");
  await page.evaluate(film);

  await goes("Bureau");
  await shows("Bureau 20");
  expect(await scenes(page)).toHaveLength(2);

  // Again and again on the same space: nothing moves, nothing is built again.
  const visits = await page.evaluate("history.length");
  for (let click = 0; click < 5; click += 1) await goes("Bureau");
  expect(await scenes(page)).toHaveLength(1);
  expect(await page.evaluate("history.length")).toBe(visits);

  // Back and forth without waiting: the last click wins.
  for (const name of ["Atelier", "Bureau", "Atelier"]) await goes(name);
  await shows("Atelier 20");
  const last = await scenes(page);
  expect(last.at(-1)?.workspace).toBe("Atelier");
  expect(last.filter((scene) => scene.loading !== "")).toEqual([]);
  await page.unrouteAll({ behavior: "ignoreErrors" });
}
