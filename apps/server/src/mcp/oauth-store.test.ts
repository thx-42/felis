import { randomBytes } from "node:crypto";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { workspace } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { createVault } from "../vault/vault.ts";
import { oauthStore } from "./oauth-store.ts";

let cleanup: () => Promise<void> = async () => undefined;
afterEach(() => cleanup());

test("a client secret read back after a restart is masked on its own", async () => {
  const database = await createTestDatabase();
  cleanup = database.cleanup;
  const workspaceId = newId();
  database.db
    .insert(workspace)
    .values({
      id: workspaceId,
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "Europe/Paris",
      createdAt: new Date(),
    })
    .run();
  const key = randomBytes(32);
  const open = () => {
    const registry = createSecretRegistry();
    const vault = createVault({ db: database.db, key, registry });
    return {
      registry,
      store: oauthStore({ vault, registry }, workspaceId, "notes"),
    };
  };
  const marker = "synthetic-client-secret-42";
  open().store.saveClient({
    client_id: "felis",
    client_secret: marker,
    redirect_uris: ["https://felis.example/callback"],
  });

  // A new process: nothing registered until the store is read.
  const restarted = open();
  expect(restarted.store.client()?.client_secret).toBe(marker);
  expect(restarted.registry.mask(`token=${marker}`)).toBe("token=[Redacted]");
});
