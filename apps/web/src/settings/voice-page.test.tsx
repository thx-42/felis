// @vitest-environment happy-dom
import type { FelisDesktop, Me, VoiceModels } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { quietBridge, voiceModelsIn } from "../desktop/testing.ts";
import { setPhone } from "../push/testing.ts";
import { loadVoiceSettings } from "../voice/voice-settings.ts";
import { VoicePage } from "./voice-page.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  delete window.felisDesktop;
  setPhone(undefined);
  localStorage.clear();
  vi.unstubAllGlobals();
});

const me: Me = {
  user: {
    id: "u1",
    handle: "teo",
    displayName: "Teo",
    description: null,
    avatarUrl: null,
    bannerUrl: null,
    appearance: null,
  },
  workspaces: [
    {
      id: "ws1",
      name: "Maison",
      icon: "🏠",
      color: "#7b93ff",
      cat: null,
      locale: "fr",
      timezone: "Europe/Paris",
      avatarUrl: null,
    },
  ],
};

const elevenLabs = {
  providerId: "el",
  name: "ElevenLabs",
  preset: "elevenlabs",
  dictationModels: ["scribe_v2", "scribe_v1"],
  readingModels: ["eleven_multilingual_v2", "eleven_flash_v2_5"],
  voices: [
    { id: "alice", name: "Alice" },
    { id: "bob", name: "Bob" },
  ],
};

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(providers: unknown[]): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      if (path === "/api/me") return json(me);
      if (path === "/api/workspaces/ws1/voice/providers") {
        return json(providers);
      }
      throw new Error(`unexpected fetch: ${path}`);
    }),
  );
}

function bridgeWith(models: VoiceModels) {
  const installVoice = vi.fn(async () => models);
  const bridge: FelisDesktop = {
    ...quietBridge(),
    voice: async () => models,
    installVoice,
  };
  return { bridge, installVoice };
}

async function show(node: ReactNode): Promise<HTMLElement> {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({
      component: () => (
        <QueryClientProvider client={client}>{node}</QueryClientProvider>
      ),
    }),
  });
  await router.load();
  const root = document.createElement("div");
  document.body.append(root);
  await act(async () => {
    const instance = createRoot(root);
    roots.push(instance);
    instance.render(<RouterProvider router={router} />);
  });
  return root;
}

/** The card of a section, found by its title. */
function card(root: HTMLElement, title: string): HTMLElement {
  const heading = [...root.querySelectorAll("h2")].find(
    (entry) => entry.textContent === title,
  );
  const section = heading?.closest("section");
  if (section === null || section === undefined) {
    throw new Error(`no card titled ${title}`);
  }
  return section;
}

/** The row whose name and description a label holds. */
function modelRow(root: HTMLElement, name: string): HTMLElement | null {
  const label = [...root.querySelectorAll("label")].find((entry) =>
    entry.textContent?.includes(name),
  );
  return label?.parentElement?.parentElement ?? null;
}

async function waitFor(check: () => boolean): Promise<void> {
  await vi.waitFor(
    async () => {
      await act(async () => undefined);
      expect(check()).toBe(true);
    },
    { timeout: 2_000, interval: 10 },
  );
}

test("the Mac app lists the three models and installs Canary", async () => {
  const { bridge, installVoice } = bridgeWith(
    voiceModelsIn({ state: "absent", bytes: 0 }),
  );
  window.felisDesktop = bridge;
  stubFetch([]);
  const root = await show(<VoicePage />);
  const dictation = card(root, "Dicter");
  await waitFor(
    () => modelRow(dictation, "Canary 180M")?.querySelector("button") != null,
  );
  expect(dictation.textContent).toContain("Parakeet v3");
  expect(dictation.textContent).toContain("Whisper turbo");
  await act(async () => {
    modelRow(dictation, "Canary 180M")?.querySelector("button")?.click();
  });
  expect(installVoice).toHaveBeenCalledWith("canary-180m");
});

test("a phone names only what it can run, and uses what it installs", async () => {
  const models: Partial<VoiceModels> = {
    "canary-180m": { state: "absent", bytes: 207_000_000 },
    "supertonic-3": { state: "absent", bytes: 145_000_000 },
  };
  const installVoice = vi.fn(async () => models);
  setPhone({ voice: async () => models, installVoice });
  stubFetch([]);
  const root = await show(<VoicePage />);
  const dictation = card(root, "Dicter");
  await waitFor(
    () => modelRow(dictation, "Canary 180M")?.querySelector("button") != null,
  );
  expect(dictation.textContent).not.toContain("Parakeet");
  expect(dictation.textContent).not.toContain("⌥");
  expect(root.textContent).toContain("restent sur ce téléphone");
  await act(async () => {
    modelRow(dictation, "Canary 180M")?.querySelector("button")?.click();
  });
  expect(installVoice).toHaveBeenCalledWith("canary-180m");
  await act(async () => {
    dictation.querySelector<HTMLInputElement>("[role=switch]")?.click();
  });
  expect(loadVoiceSettings()).toMatchObject({
    dictation: { kind: "local", model: "canary-180m" },
    sendDictation: true,
  });
});

test("Canary installed and chosen is remembered", async () => {
  const { bridge } = bridgeWith(
    voiceModelsIn(
      { state: "absent", bytes: 0 },
      { "canary-180m": { state: "installed", bytes: 400_000_000 } },
    ),
  );
  window.felisDesktop = bridge;
  stubFetch([]);
  const root = await show(<VoicePage />);
  const dictation = card(root, "Dicter");
  await waitFor(() => {
    const input = modelRow(
      dictation,
      "Canary 180M",
    )?.querySelector<HTMLInputElement>("input");
    return input != null && !input.disabled;
  });
  await act(async () => {
    modelRow(dictation, "Canary 180M")
      ?.querySelector<HTMLInputElement>("input")
      ?.click();
  });
  expect(loadVoiceSettings().dictation).toEqual({
    kind: "local",
    model: "canary-180m",
  });
});

test("a browser dictates through a provider", async () => {
  stubFetch([elevenLabs]);
  const root = await show(<VoicePage />);
  const dictation = card(root, "Dicter");
  await waitFor(() => dictation.textContent?.includes("Par API") ?? false);
  expect(dictation.textContent).not.toContain("Parakeet v3");
  expect(dictation.textContent).not.toContain("⌥ Espace");
  await act(async () => {
    modelRow(dictation, "ElevenLabs")
      ?.querySelector<HTMLInputElement>("input")
      ?.click();
  });
  expect(loadVoiceSettings().dictation).toEqual({
    kind: "api",
    workspaceId: "ws1",
    providerId: "el",
    model: "scribe_v2",
  });
});

test("without a provider, the browser points to Providers", async () => {
  stubFetch([]);
  const root = await show(<VoicePage />);
  await waitFor(
    () =>
      root.textContent?.includes(
        "Pour passer par ElevenLabs ou OpenAI, ajoute-les dans Fournisseurs",
      ) ?? false,
  );
  expect(root.querySelector('a[href*="section=providers"]')).not.toBeNull();
  // Nothing can read aloud there yet, and nothing stays "on this Mac".
  expect(root.textContent).not.toContain("Écouter un exemple");
  expect(root.textContent).not.toContain("restent sur ce Mac");
});

test("an ElevenLabs voice is remembered for reading", async () => {
  stubFetch([elevenLabs]);
  const root = await show(<VoicePage />);
  const listen = card(root, "Écouter");
  await waitFor(() => listen.textContent?.includes("Par API") ?? false);
  await act(async () => {
    modelRow(listen, "ElevenLabs")
      ?.querySelector<HTMLInputElement>("input")
      ?.click();
  });
  const voice = modelRow(listen, "ElevenLabs")?.querySelectorAll(
    "button[aria-haspopup=menu]",
  )[1];
  // The list opens on a key as well as on a press.
  await act(async () => {
    voice?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
  });
  const options = [...document.querySelectorAll("[role=menuitemradio]")];
  await act(async () => {
    options
      .find((option) => option.textContent?.includes("Bob"))
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  expect(loadVoiceSettings().reading).toEqual({
    kind: "api",
    workspaceId: "ws1",
    providerId: "el",
    model: "eleven_multilingual_v2",
    voice: "bob",
  });
});
