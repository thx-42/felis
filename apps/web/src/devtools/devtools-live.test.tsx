// @vitest-environment happy-dom
import {
  devtoolsLiveSchema,
  type DevtoolsLive as Snapshot,
} from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { i18n } from "../i18n/i18n.ts";
import { DevtoolsLive } from "./devtools-live.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => document.body.replaceChildren());

const now = Date.now();
const running = {
  runId: "run-1",
  threadId: "thread-1",
  title: "Build nightly cassé",
  channel: "dev",
  agent: "minou",
  model: "deepseek-v4.1-flash",
  startedAt: now - 4_000,
  step: 7,
  stepStartedAt: now - 3_000,
  firstTokenAt: now - 2_600,
  phase: "calling",
  tool: null,
  blocks: [
    { kind: "think", text: "Le build cherche dmg-license." },
    { kind: "text", text: "Je regarde la note de version." },
    {
      kind: "call",
      tool: "web_fetch",
      input: '{"url":"https://example.test',
      done: false,
    },
  ],
  outputTokens: 30,
  composition: {
    system: 3100,
    tools: 9800,
    context: 4100,
    messages: 2600,
    results: 21600,
    images: 0,
  },
  canStop: true,
};

async function show(live: Snapshot) {
  await i18n.changeLanguage("fr");
  const root = document.createElement("div");
  document.body.append(root);
  await act(async () =>
    createRoot(root).render(
      <QueryClientProvider client={new QueryClient()}>
        <DevtoolsLive
          live={live}
          failed={false}
          threadId="thread-1"
          onOpenHistory={() => undefined}
        />
      </QueryClientProvider>,
    ),
  );
  return root;
}

test("a running agent shows its reasoning, its words and the call it writes", async () => {
  const root = await show(
    devtoolsLiveSchema.parse({ at: now, runs: [running], last: null }),
  );
  const text = root.textContent ?? "";
  expect(text).toContain("@minou");
  expect(text).toContain("Le build cherche dmg-license.");
  expect(text).toContain("Je regarde la note de version.");
  expect(text).toContain('{"url":"https://example.test');
  expect(text).toContain("en cours d’écriture");
  expect(text).toContain("Prépare un appel");
  const buttons = [...root.querySelectorAll("button")].map(
    (button) => button.textContent,
  );
  expect(buttons).toContain("Arrêter");
  expect(buttons).toContain("Ouvrir dans l’historique");
});

test("with nothing running, the tab names the last request", async () => {
  const root = await show(
    devtoolsLiveSchema.parse({
      at: now,
      runs: [],
      last: {
        runId: "run-1",
        threadId: "thread-1",
        title: "Build nightly cassé",
        agent: "minou",
        step: 7,
        endedAt: now,
      },
    }),
  );
  const text = root.textContent ?? "";
  expect(text).toContain("Rien en cours sur l’instance");
  expect(text).toContain("Dernière requête : @minou · étape 7");
  expect(root.querySelector("button")).toBeNull();
});
