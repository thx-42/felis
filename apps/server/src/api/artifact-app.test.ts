// A compiled app with its own server (D-234, D-235), made by an agent and
// called by its human, then by a visitor with the link.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { artifactSummarySchema, dmResponseSchema } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { z } from "zod";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { type ScriptedStep, sequenceModel } from "../runs/testing.ts";
import { createSignedInApp, testOrigin } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const files = [
  {
    path: "src/main.tsx",
    content:
      'const root: HTMLElement | null = document.getElementById("root"); if (root) root.textContent = "Courses";',
  },
  {
    path: "server.ts",
    content: `type Call = { db: any; user: { name: string } | null };
export function add({ db, user }: Call, { title }: { title: string }) {
  if (!user) throw new Error("Connecte-toi");
  db.run("INSERT INTO item VALUES (?, ?)", title, user.name);
}
export const list = ({ db }: Call) => db.all("SELECT title FROM item");`,
  },
  {
    path: "migrations/0001_item.sql",
    content: "CREATE TABLE item (title TEXT, author TEXT);",
  },
];
const begin: ScriptedStep = {
  tool: {
    name: "begin_artifact",
    input: { title: "Courses" },
  },
};
const create = (list: object[]): ScriptedStep => ({
  tool: { name: "create_artifact", input: { title: "Courses", files: list } },
});

async function made(steps: ScriptedStep[]) {
  const script = sequenceModel(steps);
  server = await createSignedInApp({ modelFactory: () => script.model });
  const { ws, agentId } = await workspaceWithMoka(server);
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  await server.browser.post(`/api/threads/${dm.threadId}/messages`, {
    bodyMd: "Une liste de courses.",
  });
  await server.runs.idle();
  const { artifacts } = z
    .object({ artifacts: z.array(artifactSummarySchema) })
    .parse(
      await (
        await server.browser.get(`/api/workspaces/${ws}/artifacts`)
      ).json(),
    );
  return { artifacts, prompts: JSON.stringify(script.prompts) };
}

test("the app is served compiled, without its sources, and keeps shared data", async () => {
  const { artifacts } = await made([begin, create(files), { text: "Voilà." }]);
  const [app] = artifacts;
  if (!app) throw new Error("Moka made no app");
  const { contentUrl } = z
    .object({ contentUrl: z.string() })
    .parse(await (await server.browser.get(`/api/artifacts/${app.id}`)).json());
  const read = (path: string) => server.app.request(`${contentUrl}${path}`);
  const page = await (await read("")).text();
  expect(page).toContain('<div id="root">');
  expect(page).toContain("window.felis");
  const script = await read("_build/main.js");
  expect(script.headers.get("content-type")).toContain("text/javascript");
  expect(await script.text()).toContain("Courses");
  for (const path of [
    "server.ts",
    "src/main.tsx",
    "migrations/0001_item.sql",
  ]) {
    expect((await read(path)).status, path).toBe(404);
  }

  const address = `/api/public/artifacts/${app.slug}/call`;
  const mine = async (name: string, input?: unknown) =>
    (await server.browser.post(address, { name, input })).json();
  expect(await mine("add", { title: "Pain" })).toEqual({ value: null });
  expect(await mine("list")).toEqual({ value: [{ title: "Pain" }] });

  // Anyone may call a public page: a huge body is refused unread.
  const heavy = await server.browser.post(address, {
    name: "x".repeat(3 * 1024 * 1024),
  });
  expect(heavy.status).toBe(413);

  const visits = (name: string) =>
    server.app.request(address, {
      method: "POST",
      headers: { origin: testOrigin, "content-type": "application/json" },
      body: JSON.stringify({ name, input: { title: "Lait" } }),
    });
  expect((await visits("list")).status).toBe(404);
  await server.browser.get(`/api/artifacts/${app.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ visibility: "public" }),
  });
  expect(await (await visits("list")).json()).toEqual({
    value: [{ title: "Pain" }],
  });
  expect(await (await visits("add")).json()).toEqual({ error: "Connecte-toi" });

  const data = join(server.dataDir, "artifact-data", app.id, "app.db");
  expect(existsSync(data)).toBe(true);
  await server.browser.get(`/api/artifacts/${app.id}`, { method: "DELETE" });
  expect(existsSync(data)).toBe(false);
  expect(existsSync(join(server.dataDir, "artifact-data", app.id))).toBe(false);
});

test("an app that does not compile or start is handed back to the agent", async () => {
  const [main, backend] = files;
  const { artifacts, prompts } = await made([
    begin,
    create([{ ...main, content: "const = 1;" }]),
    create([main ?? {}, { ...backend, content: "nope();" }]),
    create([
      main ?? {},
      { path: "migrations/1.sql", content: "CREATE;" },
      backend ?? {},
    ]),
    { text: "Je reprends." },
  ]);
  expect(artifacts).toEqual([]);
  expect(prompts).toContain("src/main.tsx:1 : ne compile pas");
  expect(prompts).toContain("server.ts ne démarre pas");
  expect(prompts).toContain("migrations/1.sql");
});
