import { expect, test } from "vitest";
import {
  type BridgeCall,
  bridgeCapabilityOf,
  bridgeInbound,
  localStorageCall,
} from "./bridge-host.ts";

/** The Web Storage contract, over a Map: Node has no localStorage here. */
class MemoryStorage implements Storage {
  readonly #items = new Map<string, string>();
  get length() {
    return this.#items.size;
  }
  clear() {
    this.#items.clear();
  }
  getItem(key: string) {
    return this.#items.get(key) ?? null;
  }
  key(index: number) {
    return [...this.#items.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.#items.delete(key);
  }
  setItem(key: string, value: string) {
    this.#items.set(key, value);
  }
}

const call = (
  method: BridgeCall["method"],
  args: Omit<BridgeCall["args"], "scope">,
): BridgeCall => ({
  felis: "call",
  token: "capability-1",
  id: 1,
  method,
  args: { scope: "me", ...args },
});

test("a visitor's data stays under its artifact's prefix in the browser", () => {
  const storage = new MemoryStorage();
  storage.setItem("theme", "dark");
  const run = (slug: string, made: BridgeCall) =>
    localStorageCall(storage, slug, made);
  run("q7Kx", call("storage.set", { key: "bailleur", value: { nom: "Teo" } }));
  run("q7Kx", call("storage.set", { key: "loyer", value: 845 }));
  run("other", call("storage.set", { key: "loyer", value: 1 }));
  expect(run("q7Kx", call("storage.get", { key: "bailleur" }))).toEqual({
    nom: "Teo",
  });
  expect(run("q7Kx", call("storage.list", {}))).toEqual(["bailleur", "loyer"]);
  run("q7Kx", call("storage.delete", { key: "loyer" }));
  expect(run("q7Kx", call("storage.get", { key: "loyer" }))).toBeNull();
  expect(run("other", call("storage.get", { key: "loyer" }))).toBe(1);
  expect(storage.getItem("theme")).toBe("dark");
});

test("only a bridge message with this page's capability is accepted", () => {
  const message = {
    felis: "call",
    token: "capability-1",
    id: 1,
    method: "api",
    args: { scope: "me", key: "addTask" },
  };
  expect(bridgeInbound(message, "capability-1")).toMatchObject({
    kind: "call",
    call: { method: "api" },
  });
  expect(bridgeInbound({ ...message, token: "other" }, "capability-1")).toBe(
    undefined,
  );
  const { token: _token, ...withoutToken } = message;
  expect(bridgeInbound(withoutToken, "capability-1")).toBeUndefined();
  expect(bridgeInbound(message, undefined)).toBeUndefined();
});

test("reads the capability of an artifact page from its address", () => {
  expect(
    bridgeCapabilityOf("https://felis.test/artifact-files/payload.sig/app.js"),
  ).toBe("payload.sig");
  expect(bridgeCapabilityOf("https://felis.test/elsewhere/")).toBeUndefined();
});
