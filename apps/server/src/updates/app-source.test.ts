import { expect, test } from "vitest";
import { appSource } from "./app-source.ts";

/** The Mac app's side of the port, answering as given. */
function app(answer: (ask: string) => object) {
  const asked: string[] = [];
  let listener: (event: { data: unknown }) => void = () => undefined;
  return {
    asked,
    on: (_event: "message", next: typeof listener) => {
      listener = next;
    },
    postMessage(message: unknown) {
      const { id, ask } = message as { id: number; ask: string };
      asked.push(ask);
      queueMicrotask(() => listener({ data: { id, ...answer(ask) } }));
    },
  };
}

test("the Mac app downloads and installs for its server", async () => {
  const next = { version: "1.4.0", highlights: [] };
  const port = app(() => ({ ok: true, next }));
  const ready = await appSource(port).fetchLater("1.3.0", "stable");
  expect(ready?.version).toBe("1.4.0");
  await ready?.install();
  expect(port.asked).toEqual(["fetch", "install"]);
});

test("nothing later, or an app that cannot reach the releases", async () => {
  const none = appSource(app(() => ({ ok: true, next: null })));
  expect(await none.fetchLater("1.4.0", "stable")).toBeUndefined();
  const offline = appSource(app(() => ({ ok: false })));
  await expect(offline.fetchLater("1.4.0", "stable")).rejects.toThrow("GitHub");
});
