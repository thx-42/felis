import { expect, test } from "vitest";
import { appSource, type ParentPort } from "./app-source.ts";

/** The Mac app's side of the port, answering as given. */
function app(answer: (ask: string) => object | undefined) {
  const asked: string[] = [];
  let onMessage: (event: { data: unknown }) => void = () => undefined;
  const closes: (() => void)[] = [];
  const port = {
    on(
      event: "message" | "close",
      next: ((event: { data: unknown }) => void) | (() => void),
    ) {
      if (event === "message") {
        onMessage = next as (event: { data: unknown }) => void;
      } else {
        closes.push(next as () => void);
      }
    },
    postMessage(message: unknown) {
      const { id, ask } = message as { id: number; ask: string };
      asked.push(ask);
      const reply = answer(ask);
      if (reply !== undefined) {
        queueMicrotask(() => onMessage({ data: { id, ...reply } }));
      }
    },
  } as unknown as ParentPort;
  return {
    port,
    asked,
    close: () => {
      for (const listener of closes) listener();
    },
  };
}

test("the Mac app downloads and installs for its server", async () => {
  const next = { version: "1.4.0", highlights: [] };
  const helper = app(() => ({ ok: true, next }));
  const ready = await appSource(helper.port).fetchLater("1.3.0", "stable");
  expect(ready?.version).toBe("1.4.0");
  await ready?.install();
  expect(helper.asked).toEqual(["fetch", "install"]);
});

test("nothing later, or an app that cannot reach the releases", async () => {
  const none = appSource(app(() => ({ ok: true, next: null })).port);
  expect(await none.fetchLater("1.4.0", "stable")).toBeUndefined();
  const offline = appSource(app(() => ({ ok: false })).port);
  await expect(offline.fetchLater("1.4.0", "stable")).rejects.toThrow("GitHub");
});

test("an app that never answers is rejected at the timeout", async () => {
  const silent = app(() => undefined);
  const source = appSource(silent.port, { timeoutMs: 20 });
  await expect(source.fetchLater("1.4.0", "stable")).rejects.toMatchObject({
    code: "UPDATE_UNREACHABLE",
  });
});

test("waiters are rejected when the port closes", async () => {
  const silent = app(() => undefined);
  const source = appSource(silent.port);
  const pending = source.fetchLater("1.4.0", "stable");
  silent.close();
  await expect(pending).rejects.toMatchObject({ code: "UPDATE_UNREACHABLE" });
});

test("the server sees an installation failure when the app cannot stage its update", async () => {
  const next = { version: "1.4.0", highlights: [] };
  const helper = app((ask) =>
    ask === "fetch" ? { ok: true, next } : { ok: false },
  );
  const ready = await appSource(helper.port).fetchLater("1.3.0", "stable");
  await expect(ready?.install()).rejects.toMatchObject({
    code: "UPDATE_UNREACHABLE",
  });
});
