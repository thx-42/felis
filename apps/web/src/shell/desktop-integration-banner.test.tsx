// @vitest-environment happy-dom
import type { DesktopIntegration } from "@felis/shared";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { quietBridge } from "../desktop/testing.ts";
import { DesktopIntegrationBanner } from "./desktop-integration-banner.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  delete window.felisDesktop;
});

/** An app whose launcher is missing until a button of the banner is pressed. */
async function showMissing(): Promise<{ host: HTMLElement; calls: string[] }> {
  let state: DesktopIntegration = "missing";
  const calls: string[] = [];
  window.felisDesktop = {
    ...quietBridge(),
    desktopIntegration: async () => state,
    installDesktopIntegration: async () => {
      calls.push("install");
      state = "installed";
      return state;
    },
    dismissDesktopIntegration: async () => {
      calls.push("dismiss");
      state = "dismissed";
      return state;
    },
  };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () => {
    root.render(<DesktopIntegrationBanner />);
  });
  return { host, calls };
}

const button = (host: HTMLElement, name: string) =>
  [...host.querySelectorAll("button")].find(
    (b) => b.textContent === name || b.getAttribute("aria-label") === name,
  );

test("offers to install the launcher, then goes away once installed", async () => {
  const { host, calls } = await showMissing();
  expect(host.textContent).toContain("Felis n’est pas installé");
  await act(async () => button(host, "Installer")?.click());
  expect(calls).toEqual(["install"]);
  expect(host.textContent).toBe("");
});

test("can be dismissed without installing", async () => {
  const { host, calls } = await showMissing();
  await act(async () => button(host, "Masquer ce message")?.click());
  expect(calls).toEqual(["dismiss"]);
  expect(host.textContent).toBe("");
});

test("stays hidden in an app that cannot say", async () => {
  window.felisDesktop = quietBridge();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () => {
    root.render(<DesktopIntegrationBanner />);
  });
  expect(host.textContent).toBe("");
});
