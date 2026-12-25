// A creation's kept data is read-only, and only for members who reach the creation.
import { afterEach, expect, test } from "vitest";
import { runStorage } from "../artifacts/artifact-data.ts";
import { createArtifact } from "../artifacts/artifact-store.ts";
import { user } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { addMember } from "./gateway-testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const files = [
  {
    path: "index.html",
    content: "<!doctype html><html><body><p>Dépenses</p></body></html>",
  },
];

test("a member without access and the public link are refused the data", async () => {
  server = await createSignedInApp();
  const { ws } = await workspaceWithMoka(server);
  const ownerId = server.db.select({ id: user.id }).from(user).get()?.id ?? "";
  const made = createArtifact(server.db, {
    workspaceId: ws,
    kind: "app",
    title: "Dépenses",
    visibility: "private",
    authorMemberId: null,
    threadId: null,
    ownerUserId: ownerId,
    files,
  });
  runStorage(
    server.db,
    { artifactId: made.id, owner: "shared" },
    {
      method: "storage.set",
      key: "depenses",
      value: [{ quoi: "Marché", montant: 12 }],
    },
  );
  runStorage(
    server.db,
    { artifactId: made.id, owner: ownerId },
    { method: "storage.set", key: "brouillon", value: { ok: true } },
  );

  const own = await server.browser.get(`/api/artifacts/${made.id}/data`);
  expect(own.status).toBe(200);
  expect(await own.json()).toEqual({
    rows: [
      {
        scope: "shared",
        key: "depenses",
        value: [{ quoi: "Marché", montant: 12 }],
      },
      { scope: "me", key: "brouillon", value: { ok: true } },
    ],
  });

  // Another member of the workspace has no access to this private one.
  const lea = await addMember(server, ws);
  expect((await lea.get(`/api/artifacts/${made.id}/data`)).status).toBe(404);

  // Opening the public link changes nothing: the listing has no public route.
  const opened = await server.browser.get(`/api/artifacts/${made.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ visibility: "public" }),
  });
  expect(opened.status).toBe(200);
  const link = await server.app.request(`/api/public/artifacts/${made.slug}`);
  expect(link.status).toBe(200);
  expect(JSON.stringify(await link.json())).not.toContain("Marché");
  const anonymous = await server.app.request(`/api/artifacts/${made.id}/data`);
  expect(anonymous.status).toBe(401);
  const publicData = await server.app.request(
    `/api/public/artifacts/${made.slug}/data`,
  );
  expect(publicData.status).not.toBe(200);
  expect(publicData.status).toBeGreaterThanOrEqual(400);
});
