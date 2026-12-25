// @vitest-environment happy-dom
import type { ThisMac } from "@felis/shared";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { quietBridge } from "../desktop/testing.ts";
import "../i18n/i18n.ts";
import { OpenAtLoginRow } from "./this-mac-login.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => document.body.replaceChildren());

const mac: ThisMac = {
  appVersion: "1.4.0",
  computerName: "MacBook Air de Teo",
  system: { version: "27.2", arch: "arm64", memoryBytes: 8 * 1024 ** 3 },
  machineId: "m1",
  openAtLogin: true,
  node: "running",
  folders: [],
  permissions: {
    microphone: "granted",
    screen: "granted",
    accessibility: "granted",
  },
  screenSessions: [],
};

test("opening at login can be turned off from Ce Mac", async () => {
  const asked: boolean[] = [];
  let shown = mac;
  const root = document.createElement("div");
  document.body.append(root);
  const instance = createRoot(root);
  const render = () =>
    instance.render(
      <OpenAtLoginRow
        mac={shown}
        bridge={{
          ...quietBridge(),
          setOpenAtLogin: async (on) => {
            asked.push(on);
            return { ...mac, openAtLogin: on };
          },
        }}
        onChanged={(next) => {
          shown = next;
          render();
        }}
      />,
    );
  await act(async () => render());
  const toggle = root.querySelector<HTMLButtonElement>("[role=switch]");
  expect(toggle?.getAttribute("aria-checked")).toBe("true");
  await act(async () => toggle?.click());
  expect(asked).toEqual([false]);
  expect(toggle?.getAttribute("aria-checked")).toBe("false");
  act(() => instance.unmount());
});
