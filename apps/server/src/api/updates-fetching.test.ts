import { instanceUpdateSchema } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp, testOrigin } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;

afterEach(async () => {
  await server.cleanup();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function state(response: Promise<Response> | Response) {
  const answered = await response;
  expect(answered.status).toBe(200);
  return instanceUpdateSchema.parse(await answered.json());
}

test("installing is refused while a check is fetching", async () => {
  const gate = deferred<undefined>();
  const started = deferred<void>();
  const source = {
    updatable: async () => "yes" as const,
    fetchLater: async () => {
      started.resolve();
      await gate.promise;
      return { version: "1.1.0", highlights: [], install: async () => {} };
    },
  };
  server = await createSignedInApp({ updateSource: source });
  const checking = server.browser.post("/api/updates/check", {});
  await started.promise;

  const refused = await server.browser.post("/api/updates/install", {
    when: "now",
  });

  expect(refused.status).toBe(409);
  expect(await refused.json()).toMatchObject({ code: "UPDATE_RUNNING" });
  gate.resolve(undefined);
  await checking;
});

test("changing channel during a fetch looks in the new channel", async () => {
  const stableGate = deferred<undefined>();
  const started = deferred<void>();
  const asked: string[] = [];
  const source = {
    updatable: async () => "yes" as const,
    fetchLater: async (_current: string, channel: "stable" | "nightly") => {
      asked.push(channel);
      if (channel === "stable") {
        started.resolve();
        await stableGate.promise;
        return undefined;
      }
      return {
        version: "1.1.0-nightly.202612150305",
        highlights: [],
        install: async () => {},
      };
    },
  };
  server = await createSignedInApp({ updateSource: source });
  const checking = server.browser.post("/api/updates/check", {});
  await started.promise;

  const chosen = await server.browser.get("/api/updates/channel", {
    method: "PUT",
    body: JSON.stringify({ channel: "nightly" }),
    headers: { "content-type": "application/json", origin: testOrigin },
  });
  expect(chosen.status).toBe(200);
  stableGate.resolve(undefined);
  await checking;

  await expect
    .poll(async () => (await state(server.browser.get("/api/updates"))).next)
    .toEqual({ version: "1.1.0-nightly.202612150305", highlights: [] });
  expect(asked).toEqual(["stable", "nightly"]);
});

test("a transient updatable failure is retried on the next look", async () => {
  let calls = 0;
  const source = {
    updatable: async () => {
      calls += 1;
      if (calls === 1) throw new Error("spawner is still starting");
      return "yes" as const;
    },
    fetchLater: async () => ({
      version: "1.1.0",
      highlights: [],
      install: async () => {},
    }),
  };
  server = await createSignedInApp({ updateSource: source });

  const found = await state(server.browser.post("/api/updates/check", {}));

  expect(found.next?.version).toBe("1.1.0");
  expect(calls).toBe(2);
});
