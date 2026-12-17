import type { Locator } from "playwright";
import { expect } from "vitest";
import {
  answered,
  conversation,
  pressInFrame,
  shot,
  write,
} from "./actions.ts";
import type { World } from "./world.ts";

const form = {
  title: "Réservation",
  components: [
    { id: "root", component: "Column", children: ["intro", "nom", "ok"] },
    { id: "intro", component: "Text", text: "Pour combien de personnes ?" },
    {
      id: "nom",
      component: "TextField",
      label: "Nom",
      value: { "@path": "/nom" },
    },
    {
      id: "ok",
      component: "Button",
      child: "ok_label",
      variant: "primary",
      action: {
        event: { name: "reserver", context: { nom: { "@path": "/nom" } } },
      },
    },
    { id: "ok_label", component: "Text", text: "Réserver" },
  ],
  data: { nom: "" },
};

const picture = "https://images.example.test/chat.png";

/** Slice 3, additions: an A2UI interface drawn, filled and sent back to the agent. */
export async function showsAnInterface(world: World): Promise<void> {
  const { page, fake } = world;
  // A pixel stands in for a picture of the web: no network is used.
  await page.route(picture, async (route) =>
    route.fulfill({
      contentType: "image/png",
      body: await page.screenshot({
        clip: { x: 0, y: 0, width: 40, height: 40 },
      }),
    }),
  );
  fake.queue({
    chunks: [`Remplis ceci. ![un chat](${picture})`],
    tool: { name: "show_ui", input: form },
  });
  await write(page, "Je veux réserver.");
  const thread = conversation(page);
  await thread.getByText("Pour combien de personnes ?").waitFor();
  await thread.getByRole("textbox", { name: "Nom" }).fill("Teo");
  const drawn = thread.getByRole("img", { name: "un chat" });
  await drawn.waitFor();
  expect(
    // Read once decoded: before, the width is still 0.
    await drawn.evaluate(async (node) => {
      const image = node as { decode(): Promise<void>; naturalWidth: number };
      await image.decode();
      return image.naturalWidth;
    }),
  ).toBe(40);
  await shot(page, "t3-08-a2ui");
  fake.queue({ chunks: ["C’est réservé pour Teo."] });
  await thread.getByRole("button", { name: "Réserver" }).click();
  await answered(page, "C’est réservé pour Teo.");
  expect(fake.calls.at(-1)?.body).toContain("- nom : Teo");
  // What the interface sent is for the agent: the thread does not show it.
  await thread.getByText("✓ Réponse envoyée").waitFor();
  expect(await thread.getByText("nom : Teo").count()).toBe(0);
}

/** Resolves once the element has kept the same box for 200 ms. */
async function settled(locator: Locator): Promise<void> {
  let last = "";
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const box = JSON.stringify(await locator.boundingBox());
    if (box === last) return;
    last = box;
    await new Promise((done) => setTimeout(done, 200));
  }
  throw new Error("L’iframe ne se stabilise pas.");
}

/** What the free page tries to reach; the CSP must refuse it. */
export const pageProbe = "/api/me";

const dice = `<p id="state">Page prête</p>
<button onclick="felis.send('J’ai fait 6')">Lancer</button>
<script>
  fetch("${pageProbe}").then(
    () => { document.getElementById("state").textContent = "fuite"; },
    () => { document.getElementById("state").textContent = "réseau bloqué"; },
  );
</script>`;

/** An isolated free page: no network, it answers through felis.send. */
export async function showsAFreePage(world: World): Promise<void> {
  const { page, fake } = world;
  fake.queue({
    chunks: ["Lance le dé."],
    tool: { name: "show_html", input: { title: "Dés", html: dice } },
  });
  await write(page, "Un dé ?");
  const frame = page.frameLocator('iframe[title="Dés"]');
  await frame.getByText("réseau bloqué").waitFor();
  await shot(page, "t3-09-page");
  // The frame takes the page's height, and the pinned thread scrolls: wait.
  const frameBox = page.locator('iframe[title="Dés"]');
  await settled(frameBox);
  const viewport = await frame.locator("html").evaluate((node) => {
    const html = node as {
      clientHeight: number;
      scrollHeight: number;
    };
    return { client: html.clientHeight, scroll: html.scrollHeight };
  });
  expect(viewport.scroll).toBeLessThanOrEqual(viewport.client);
  expect((await frameBox.boundingBox())?.height ?? 0).toBeLessThan(160);
  fake.queue({ chunks: ["Bien joué."] });
  await pressInFrame(frame.getByRole("button", { name: "Lancer" }));
  await answered(page, "Bien joué.");
  expect(fake.calls.at(-1)?.body).toContain("J’ai fait 6");
  // The refused request shows in the console: the final check expects it.
  expect(world.problems.some((text) => text.includes(pageProbe))).toBe(true);
}
