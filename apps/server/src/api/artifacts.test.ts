// An agent makes an app in a private conversation; the human shares it by link.
import { artifactSummarySchema, dmResponseSchema } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { z } from "zod";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { type ScriptedStep, sequenceModel } from "../runs/testing.ts";
import { createSignedInApp, testOrigin } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const page =
  '<!doctype html><html><head><title>Quittances</title></head><body><main id="app"></main><script src="app.js"></script></body></html>';
const files = [
  { path: "index.html", content: page },
  { path: "app.js", content: "document.title = 'Loyer';" },
];
const viewSchema = z.object({
  artifact: artifactSummarySchema,
  contentUrl: z.string(),
});
const listSchema = z.object({ artifacts: z.array(artifactSummarySchema) });

async function withArtifact(
  input: { title: string; kind?: string; files: object[] } = {
    title: "Quittances",
    files,
  },
) {
  const script = { current: sequenceModel([{ text: "Salut." }]) };
  server = await createSignedInApp({
    modelFactory: () => script.current.model,
  });
  const { ws, agentId } = await workspaceWithMoka(server);
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  const say = async (steps: ScriptedStep[]) => {
    script.current = sequenceModel(steps);
    await server.browser.post(`/api/threads/${dm.threadId}/messages`, {
      bodyMd: "Vas-y.",
    });
    await server.runs.idle();
    return script.current.prompts;
  };
  await say([
    {
      text: "Je te prépare ça.",
      tool: {
        name: "begin_artifact",
        input: { title: input.title, kind: input.kind },
      },
    },
    { tool: { name: "create_artifact", input } },
    { text: "Voilà." },
  ]);
  const listed = listSchema.parse(
    await (await server.browser.get(`/api/workspaces/${ws}/artifacts`)).json(),
  ).artifacts;
  const [made] = listed;
  if (!made) throw new Error("Moka made no artifact");
  return { ws, say, made, script };
}

const view = async (id: string) =>
  viewSchema.parse(
    await (await server.browser.get(`/api/artifacts/${id}`)).json(),
  );

test("Moka's app is private to its human and served sandboxed under a token", async () => {
  const { made } = await withArtifact();
  expect(made).toMatchObject({
    title: "Quittances",
    visibility: "private",
    version: 1,
  });
  const { contentUrl } = await view(made.id);
  // No cookie: the frame is an opaque origin; the token alone grants the files.
  const index = await server.app.request(contentUrl);
  expect(index.status).toBe(200);
  const policy = index.headers.get("content-security-policy") ?? "";
  expect(policy).toContain("sandbox allow-scripts");
  expect(policy).toContain(`connect-src ${testOrigin}${contentUrl}`);
  const html = await index.text();
  expect(html.indexOf("window.felis")).toBeLessThan(html.indexOf("app.js"));
  const script = await server.app.request(`${contentUrl}app.js`);
  expect(script.headers.get("content-type")).toContain("text/javascript");
  // Loaded from the frame's opaque origin: cross-origin, without credentials.
  expect(script.headers.get("cross-origin-resource-policy")).toBe(
    "cross-origin",
  );
  const forged = contentUrl.replace(/\.[^./]+\/$/, ".AAAA/");
  expect((await server.app.request(forged)).status).toBe(404);
  expect((await server.app.request(`${contentUrl}../x.js`)).status).toBe(404);
});

test("Moka edits on the version it read, and a stale version is refused", async () => {
  const { made, say } = await withArtifact();
  const edit = (base: number, title: string): ScriptedStep => ({
    tool: {
      name: "edit_artifact",
      input: {
        artifact: made.slug,
        base_version: base,
        edits: [
          { path: "app.js", old_text: "'Loyer'", new_text: `'${title}'` },
        ],
      },
    },
  });
  await say([edit(1, "Loyer v2"), { text: "ok" }]);
  const prompts = await say([edit(1, "Loyer v3"), { text: "ok" }]);
  expect(JSON.stringify(prompts.at(-1))).toContain(
    "version est maintenant la 2",
  );
  const { artifact } = await view(made.id);
  expect(artifact.version).toBe(2);
  const old = await server.browser.get(
    `/api/artifacts/${made.id}/files?version=1`,
  );
  expect(JSON.stringify(await old.json())).toContain("'Loyer'");
});

test("a public link opens without an account; a private one does not", async () => {
  const { made } = await withArtifact();
  const anonymous = (path: string, init?: RequestInit) =>
    server.app.request(path, {
      ...init,
      headers: { origin: testOrigin, "content-type": "application/json" },
    });
  const publicPath = `/api/public/artifacts/${made.slug}`;
  expect((await anonymous(publicPath)).status).toBe(404);
  await server.browser.get(`/api/artifacts/${made.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ visibility: "public" }),
  });
  const opened = await anonymous(publicPath);
  expect(opened.status).toBe(200);
  expect(await opened.json()).toMatchObject({
    signedIn: false,
    place: null,
    artifact: { title: "Quittances" },
  });
  const write = await anonymous(`${publicPath}/storage`, {
    method: "POST",
    body: JSON.stringify({
      scope: "shared",
      method: "storage.set",
      key: "k",
      value: 1,
    }),
  });
  expect(write.status).toBe(401);

  // Taking the link back also cuts the file address already handed out.
  const view = await (await anonymous(publicPath)).json();
  const { contentUrl } = z.object({ contentUrl: z.string() }).parse(view);
  expect((await server.app.request(contentUrl)).status).toBe(200);
  await server.browser.get(`/api/artifacts/${made.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ visibility: "private" }),
  });
  expect((await server.app.request(contentUrl)).status).toBe(404);
});

test("a member keeps their own data and shares some with everyone", async () => {
  const { made } = await withArtifact();
  const call = async (body: object) =>
    (await (
      await server.browser.post(
        `/api/public/artifacts/${made.slug}/storage`,
        body,
      )
    ).json()) as {
      value: unknown;
    };
  await call({
    scope: "me",
    method: "storage.set",
    key: "bailleur",
    value: { nom: "Teo" },
  });
  await call({
    scope: "shared",
    method: "storage.set",
    key: "loyer",
    value: 845,
  });
  expect(
    (await call({ scope: "me", method: "storage.get", key: "bailleur" })).value,
  ).toEqual({ nom: "Teo" });
  expect(
    (await call({ scope: "me", method: "storage.get", key: "loyer" })).value,
  ).toBeNull();
  expect(
    (await call({ scope: "shared", method: "storage.list", prefix: "lo" }))
      .value,
  ).toEqual(["loyer"]);
});

test("a pin on a design's board wakes its agent, and a later version settles it", async () => {
  const canvas = {
    boards: [
      { file: "home.html", title: "Accueil", x: 0, y: 0, w: 1280, h: 800 },
    ],
  };
  const { made, say, script } = await withArtifact({
    title: "Site du cabinet",
    kind: "design",
    files: [
      { path: "canvas.json", content: JSON.stringify(canvas) },
      { path: "home.html", content: "<h1>Cabinet Lemoine</h1>" },
    ],
  });
  script.current = sequenceModel([{ text: "Je corrige." }]);
  const posted = await server.browser.post(
    `/api/artifacts/${made.id}/comments`,
    {
      board: "home.html",
      boardTitle: "Accueil",
      x: 40,
      y: 60,
      text: "Le titre est trop petit",
    },
  );
  expect(posted.status).toBe(201);
  await server.runs.idle();
  expect(JSON.stringify(script.current.prompts)).toContain(
    "Le titre est trop petit",
  );
  const settled = async () =>
    z
      .object({ comments: z.array(z.object({ settled: z.boolean() })) })
      .parse(
        await (
          await server.browser.get(`/api/artifacts/${made.id}/comments`)
        ).json(),
      )
      .comments.map((comment) => comment.settled);
  expect(await settled()).toEqual([false]);
  await say([
    {
      tool: {
        name: "edit_artifact",
        input: {
          artifact: made.slug,
          base_version: 1,
          edits: [
            {
              path: "home.html",
              old_text: "<h1>",
              new_text: '<h1 style="font-size:3em">',
            },
          ],
        },
      },
    },
    { text: "ok" },
  ]);
  expect(await settled()).toEqual([true]);
});

test("an app asks Moka's model for a member, never for a visitor", async () => {
  const { made, script } = await withArtifact();
  // A question without tools is a generate call: the model answers in JSON.
  script.current = sequenceModel([], { answer: "Loyer de décembre : 845 €." });
  const ask = `/api/public/artifacts/${made.slug}/ask`;
  const asked = await server.browser.post(ask, {
    prompt: "Résume la quittance.",
  });
  expect(await asked.json()).toEqual({ text: "Loyer de décembre : 845 €." });
  expect(JSON.stringify(script.current.guardPrompts)).toContain(
    "Résume la quittance.",
  );
  await server.browser.get(`/api/artifacts/${made.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ visibility: "public" }),
  });
  const visitor = await server.app.request(ask, {
    method: "POST",
    headers: { origin: testOrigin, "content-type": "application/json" },
    body: JSON.stringify({ prompt: "Dépense ses crédits." }),
  });
  expect(visitor.status).toBe(401);
});
