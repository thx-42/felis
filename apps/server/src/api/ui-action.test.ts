// An interface an agent shows (D-047), and the action a human sends back.
import {
  type AiSettings,
  aiSettingsSchema,
  createAgentResponseSchema,
  threadStateSchema,
  workspaceSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { provider } from "../db/schema.ts";
import { saveAiSettings } from "../providers/ai-settings.ts";
import { type ScriptedStep, sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const form = {
  title: "Réservation",
  components: [
    { id: "root", component: "Column", children: ["nom", "ok"] },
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
      action: {
        event: { name: "reserver", context: { nom: { "@path": "/nom" } } },
      },
    },
    { id: "ok_label", component: "Text", text: "Réserver" },
  ],
  data: { nom: "" },
};

async function setUp(steps: ScriptedStep[]) {
  let script = sequenceModel([{ text: "Salut." }]);
  server = await createSignedInApp({ modelFactory: () => script.model });
  const ws = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  ).id;
  server.db
    .insert(provider)
    .values({
      id: newId(),
      workspaceId: ws,
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(ws, "key", "sk-secret"),
    })
    .run();
  const created = createAgentResponseSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/agents`, {
        handle: "moka",
        name: "Moka",
        description: "",
        appearance: { hue: 240, pattern: "solid" },
        provider: "deepseek",
        model: "deepseek-chat",
        body: "Tu es Moka.",
      })
    ).json(),
  );
  await server.runs.idle();
  script = sequenceModel(steps);
  const allow = (patch: Partial<AiSettings>) =>
    saveAiSettings(server.db, ws, { ...aiSettingsSchema.parse({}), ...patch });
  return { threadId: created.threadId ?? "", script, allow };
}

async function messages(threadId: string) {
  const response = await server.browser.get(
    `/api/threads/${threadId}/messages`,
  );
  return threadStateSchema.parse(await response.json()).messages;
}

test("a shown interface sends its action back to the agent, which answers", async () => {
  const { threadId, script } = await setUp([
    { tool: { name: "show_ui", input: form } },
    { text: "C’est réservé." },
  ]);
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Je veux réserver.",
  });
  await server.runs.idle();
  const shown = (await messages(threadId)).at(-1);
  expect(shown?.card).toMatchObject({ kind: "ui", title: "Réservation" });

  const sent = await server.browser.post(
    `/api/messages/${shown?.id}/ui-action`,
    {
      action: "reserver",
      context: { nom: "Teo" },
    },
  );
  expect(sent.status).toBe(201);
  await server.runs.idle();

  const after = await messages(threadId);
  expect(after.find((m) => m.id === shown?.id)?.card).toMatchObject({
    answer: { action: "reserver", context: { nom: "Teo" } },
  });
  expect(after.at(-2)?.bodyMd).toBe("**Réservation** · reserver\n- nom : Teo");
  expect(after.at(-1)?.bodyMd).toBe("C’est réservé.");
  expect(script.prompts.at(-1)).toContain("- nom : Teo");
});

test("an interface the browser would refuse goes back to the agent", async () => {
  const icon = (name: string) => ({
    components: [{ id: "root", component: "Icon", name }],
  });
  const { threadId, script } = await setUp([
    { tool: { name: "show_ui", input: icon("plane") } },
    { tool: { name: "show_ui", input: icon("star") } },
  ]);
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Montre.",
  });
  await server.runs.idle();
  expect(script.prompts[1]).toContain("Interface refusée");
  expect(script.prompts[1]).toContain("received 'plane'");
  expect((await messages(threadId)).at(-1)?.card).toMatchObject({
    components: [{ name: "star" }],
  });
});

test("an interface without a root is not shown", async () => {
  const { threadId } = await setUp([
    {
      tool: {
        name: "show_ui",
        input: { components: [{ id: "a", component: "Text", text: "x" }] },
      },
    },
    { text: "Désolé." },
  ]);
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Montre.",
  });
  await server.runs.idle();
  expect((await messages(threadId)).some((m) => m.card?.kind === "ui")).toBe(
    false,
  );
});

test("a free page sends a bounded text through felis.send", async () => {
  const { threadId, script } = await setUp([
    {
      tool: {
        name: "show_html",
        input: { title: "Dés", html: "<button>Lancer</button>" },
      },
    },
    { text: "Un six !" },
  ]);
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Lance un dé.",
  });
  await server.runs.idle();
  const shown = (await messages(threadId)).at(-1);
  expect(shown?.card).toMatchObject({ kind: "html", title: "Dés" });
  const page = await server.browser.get(`/api/messages/${shown?.id}/page`);
  const policy = page.headers.get("content-security-policy") ?? "";
  expect(policy).toContain("sandbox allow-scripts");
  expect(policy).toContain("connect-src 'none'");
  expect(policy).toContain("frame-ancestors 'self'");
  expect(await page.text()).toContain("<body><button>Lancer</button></body>");
  const url = `/api/messages/${shown?.id}/ui-action`;

  const tooLong = await server.browser.post(url, {
    action: "send",
    context: { text: "x".repeat(2001) },
  });
  expect(tooLong.status).toBe(422);
  const sent = await server.browser.post(url, {
    action: "send",
    context: { text: "J’ai fait 6" },
  });
  expect(sent.status).toBe(201);
  await server.runs.idle();

  const after = await messages(threadId);
  expect(after.find((m) => m.id === shown?.id)?.card).toMatchObject({
    sent: 1,
  });
  expect(after.at(-2)?.bodyMd).toBe("**Dés**\n\nJ’ai fait 6");
  expect(script.prompts.at(-1)).toContain("Elle a envoyé 1 message.");
});

test("a page shown with a refused interface does not leave the agent waiting", async () => {
  const bad = {
    components: [{ id: "root", component: "Icon", name: "plane" }],
  };
  const { threadId, script } = await setUp([
    {
      tool: { name: "show_html", input: { title: "Dés", html: "<p>6</p>" } },
      also: { name: "show_ui", input: bad },
    },
    { text: "Voilà la page." },
  ]);
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Refais la démo.",
  });
  await server.runs.idle();
  expect(script.prompts[1]).toContain("La carte sera affichée");
  expect(script.prompts[1]).toContain("Une seule carte par message");
  expect((await messages(threadId)).at(-1)).toMatchObject({
    bodyMd: "Voilà la page.",
    card: { kind: "html", title: "Dés" },
  });
});

const vague = {
  ...form,
  components: form.components.map((one) =>
    one.id === "ok_label"
      ? { ...one, text: "Valider" }
      : one.id === "ok"
        ? { ...one, variant: "primary" }
        : one,
  ),
};

test("an interface that breaks a design rule goes back with what to change", async () => {
  const { threadId, script } = await setUp([
    { tool: { name: "show_ui", input: vague } },
    { tool: { name: "show_ui", input: form } },
  ]);
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Je veux réserver.",
  });
  await server.runs.idle();
  expect(script.prompts.at(-1)).toContain("ne dit pas ce qui va se passer");
  expect((await messages(threadId)).at(-1)?.card).toMatchObject({
    components: form.components,
  });
});

test("the space may stop that check, and close whole pages", async () => {
  const { threadId, script, allow } = await setUp([
    { tool: { name: "show_ui", input: vague } },
    { tool: { name: "show_html", input: { html: "<p>Salut</p>" } } },
    { text: "Je te le dis en mots." },
  ]);
  allow({ checkUi: false, freePages: false });
  const ask = async () => {
    await server.browser.post(`/api/threads/${threadId}/messages`, {
      bodyMd: "Montre-moi.",
    });
    await server.runs.idle();
    return (await messages(threadId)).at(-1);
  };
  expect((await ask())?.card).toMatchObject({ kind: "ui" });
  expect(await ask()).toMatchObject({
    card: null,
    bodyMd: "Je te le dis en mots.",
  });
  expect(script.prompts.at(-1)).not.toContain("`show_html` :");
});
