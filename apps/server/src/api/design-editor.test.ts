// A human edits a design by hand and comments a style group (D-126).
import { artifactSummarySchema, dmResponseSchema } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { z } from "zod";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSignedInApp, testOrigin } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const button = (label: string) =>
  `<button class="cta" data-style="Bouton principal" style="border-radius: 10px">${label}</button>`;
const board = (title: string, body: string) =>
  `<!doctype html><html><head><title>${title}</title></head><body><main><h1>${title}</h1>${body}</main></body></html>`;
const canvas = {
  boards: [
    { file: "home.html", title: "Accueil", x: 0, y: 0, w: 390, h: 844 },
    { file: "country.html", title: "Fiche pays", x: 470, y: 0, w: 390, h: 844 },
  ],
};
const files = [
  { path: "canvas.json", content: JSON.stringify(canvas) },
  {
    path: "home.html",
    content: board("Accueil", button("Comparer") + button("Voir la carte")),
  },
  { path: "country.html", content: board("Japon", button("Ajouter")) },
];
const tokens = `:root {
  /* @token color "Encre" */
  --ink: #1f1a15;
  --accent: #5a7d4a; /* @token color "Matcha" */
  --radius: 12px; /* @token length "Arrondi" */
}`;
const tweakCanvas = {
  ...canvas,
  tweaks: [
    {
      name: "radius",
      label: "Arrondi",
      type: "range",
      var: "--radius",
      min: 0,
      max: 24,
      step: 1,
      unit: "px",
    },
  ],
};
const tweakFiles = [
  { path: "canvas.json", content: JSON.stringify(tweakCanvas) },
  { path: "tokens.css", content: tokens },
  { path: "home.html", content: board("Accueil", button("Comparer")) },
  { path: "country.html", content: board("Japon", button("Ajouter")) },
];
const viewSchema = z.object({
  artifact: artifactSummarySchema,
  contentUrl: z.string(),
});
const tokenSchema = z.object({
  name: z.string(),
  label: z.string(),
  type: z.string(),
  value: z.string(),
});

async function design(chosen = files) {
  const script = { current: sequenceModel([{ text: "Salut." }]) };
  server = await createSignedInApp({
    modelFactory: () => script.current.model,
  });
  const { ws, agentId } = await workspaceWithMoka(server);
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  script.current = sequenceModel([
    {
      text: "Je te fais les écrans.",
      tool: {
        name: "begin_artifact",
        input: { title: "Visas", kind: "design" },
      },
    },
    {
      tool: {
        name: "create_artifact",
        input: { title: "Visas", kind: "design", files: chosen },
      },
    },
    { text: "Voilà." },
  ]);
  await server.browser.post(`/api/threads/${dm.threadId}/messages`, {
    bodyMd: "Les écrans.",
  });
  await server.runs.idle();
  const listed = z
    .object({ artifacts: z.array(artifactSummarySchema) })
    .parse(
      await (
        await server.browser.get(`/api/workspaces/${ws}/artifacts`)
      ).json(),
    );
  const [made] = listed.artifacts;
  if (!made) throw new Error("Moka made no design");
  const read = async (path: string) => {
    const { contentUrl } = viewSchema.parse(
      await (await server.browser.get(`/api/artifacts/${made.id}`)).json(),
    );
    return (
      await server.app.request(`${testOrigin}${contentUrl}${path}`)
    ).text();
  };
  return { made, script, read };
}

test("a board's elements are numbered, and a hand edit is a new version", async () => {
  const { made, read } = await design();
  const served = await read("home.html");
  // main 0, h1 1, the buttons 2 and 3; the editor's script comes along.
  expect(served).toContain(
    'data-style="Bouton principal" style="border-radius: 10px" data-cg="3"',
  );
  expect(served).toContain('felis: "design"');
  const edit = (body: object) =>
    server.browser.post(`/api/artifacts/${made.id}/edits`, body);
  const saved = await edit({
    version: 1,
    board: "home.html",
    edits: [
      { id: 2, style: { "border-radius": "4px" } },
      { id: 1, text: "Mes <visas>" },
    ],
  });
  expect(saved.status).toBe(200);
  const home = await read("home.html");
  expect(home).toContain('<h1 data-cg="1">Mes &lt;visas&gt;</h1>');
  expect(home).toContain('style="border-radius: 4px" data-cg="2">Comparer');
  // Saved over an older version, or out of the style attribute: refused.
  expect(
    (
      await edit({
        version: 1,
        board: "home.html",
        edits: [{ id: 1, text: "x" }],
      })
    ).status,
  ).toBe(409);
  const breakOut = { "border-radius": '0" onclick="x' };
  expect(
    (
      await edit({
        version: 2,
        board: "home.html",
        edits: [{ id: 2, style: breakOut }],
      })
    ).status,
  ).toBe(400);
  const notes = [{ id: "n1", x: 900, y: 0, text: "Garder le globe en haut" }];
  expect((await edit({ version: 2, notes })).status).toBe(200);
  expect(JSON.parse(await read("canvas.json")).notes).toEqual(notes);
});

test("a structural change is a new version, and the layers come back", async () => {
  const { made, read } = await design();
  const saved = await server.browser.post(`/api/artifacts/${made.id}/edits`, {
    version: 1,
    board: "home.html",
    structure: {
      op: "insert",
      kind: "text",
      parent: 0,
      index: 0,
      name: "Note",
      text: "Nouveau",
    },
  });
  expect(saved.status).toBe(200);
  const answer = z
    .object({
      artifact: artifactSummarySchema,
      layers: z.array(
        z.object({
          id: z.number(),
          tag: z.string(),
          name: z.string(),
          hidden: z.boolean(),
          parent: z.number().nullable(),
        }),
      ),
    })
    .parse(await saved.json());
  expect(answer.artifact.version).toBe(2);
  expect(answer.layers).toContainEqual({
    id: 1,
    tag: "p",
    name: "Note",
    hidden: false,
    parent: 0,
  });
  expect(await read("home.html")).toContain('data-name="Note"');
});

test("a token or a tweak is a new version, and the design reads them back", async () => {
  const { made, read } = await design(tweakFiles);
  const edit = (body: object) =>
    server.browser.post(`/api/artifacts/${made.id}/edits`, body);
  const editAnswer = z.object({
    artifact: artifactSummarySchema,
    tokens: z.array(tokenSchema),
  });

  const saved = await edit({
    version: 1,
    token: { name: "--accent", value: "#c2410c" },
  });
  expect(saved.status).toBe(200);
  const tokenEdit = editAnswer.parse(await saved.json());
  expect(tokenEdit.artifact.version).toBe(2);
  expect(tokenEdit.tokens).toContainEqual({
    name: "--accent",
    label: "Matcha",
    type: "color",
    value: "#c2410c",
  });

  // Out of the range, or a setting the canvas does not declare: refused.
  const status = async (tweak: object) =>
    (await edit({ version: 2, tweak })).status;
  expect(await status({ name: "radius", value: "30" })).toBe(400);
  expect(await status({ name: "shadow", value: "3" })).toBe(404);

  const tweaked = await edit({
    version: 2,
    tweak: { name: "radius", value: "16" },
  });
  expect(tweaked.status).toBe(200);
  expect(editAnswer.parse(await tweaked.json()).artifact.version).toBe(3);
  expect(await read("tokens.css")).toContain("--radius: 16px");

  const state = z
    .object({
      tokens: z.array(tokenSchema),
      tweaks: z.array(
        z.object({ name: z.string(), type: z.string(), var: z.string() }),
      ),
      values: z.record(z.string(), z.string()),
    })
    .parse(
      await (
        await server.browser.get(`/api/artifacts/${made.id}/design`)
      ).json(),
    );
  expect(state.tokens).toContainEqual({
    name: "--radius",
    label: "Arrondi",
    type: "length",
    value: "16px",
  });
  expect(state.tweaks.map((tweak) => tweak.name)).toEqual(["radius"]);
  expect(state.values).toEqual({ "--radius": "16px" });
});

test("the design gives every board's layers, for the Layers panel", async () => {
  const { made } = await design(tweakFiles);
  const answer = await server.browser.get(`/api/artifacts/${made.id}/design`);
  const { layers } = z
    .object({
      layers: z.record(
        z.string(),
        z.array(z.object({ id: z.number(), name: z.string() })),
      ),
    })
    .parse(await answer.json());
  expect(Object.keys(layers).sort()).toEqual(["country.html", "home.html"]);
  expect(layers["home.html"]?.map((layer) => layer.name)).toContain("Comparer");
});

test("a comment on one button reaches every button of its style", async () => {
  const { made, script } = await design();
  script.current = sequenceModel([{ text: "Je corrige." }]);
  const comment = (element: object) =>
    server.browser.post(`/api/artifacts/${made.id}/comments`, {
      board: "home.html",
      boardTitle: "Accueil",
      element,
      text: "Trop arrondi.",
    });
  expect((await comment({ id: 2, scope: "all" })).status).toBe(201);
  await server.runs.idle();
  const told = JSON.stringify(script.current.prompts);
  expect(told).toContain("style « Bouton principal » (3 éléments");
  expect(told).toContain("Comparer");
  script.current = sequenceModel([{ text: "Je corrige." }]);
  expect((await comment({ id: 2, scope: "one" })).status).toBe(201);
  await server.runs.idle();
  expect(JSON.stringify(script.current.prompts)).toContain(
    "seulement celui-ci",
  );
});
