// File grants stop working as soon as their holder loses the artifact.
import { randomBytes } from "node:crypto";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createArtifact, setVisibility } from "../artifacts/artifact-store.ts";
import { signFiles } from "../artifacts/token.ts";
import { createTestDatabase } from "../db/testing.ts";
import { artifactFileRoutes } from "./artifact-files.ts";

const origin = "https://felis.test";
const key = randomBytes(32);
let database: Awaited<ReturnType<typeof createTestDatabase>>;
let app: Hono;

beforeEach(async () => {
  database = await createTestDatabase();
  const now = Date.now();
  database.db.run(
    `INSERT INTO user (id, display_name, email, handle, created_at, updated_at)
     VALUES ('owner', 'Owner', 'o@users.felis.invalid', 'owner', ${now}, ${now})`,
  );
  database.db.run(
    `INSERT INTO user (id, display_name, email, handle, created_at, updated_at)
     VALUES ('u2', 'Member', 'u2@users.felis.invalid', 'member', ${now}, ${now})`,
  );
  database.db.run(
    `INSERT INTO workspace (id, name, icon, locale, timezone, created_at)
     VALUES ('w1', 'Maison', 'M', 'fr', 'Europe/Paris', ${now})`,
  );
  database.db.run(
    `INSERT INTO member (id, workspace_id, user_id, role) VALUES ('m2', 'w1', 'u2', 'member')`,
  );
  app = new Hono().route("/", artifactFileRoutes(database.db, key, origin));
});
afterEach(() => database.cleanup());

const files = [
  {
    path: "index.html",
    content: "<!doctype html><html><head></head><body>hi</body></html>",
  },
  { path: "app.js", content: "console.log('ok');" },
];

function made(visibility: "workspace" | "public" | "private") {
  return createArtifact(database.db, {
    workspaceId: "w1",
    kind: "app",
    title: "App",
    visibility,
    authorMemberId: null,
    threadId: null,
    ownerUserId: "owner",
    files,
  });
}

const urlOf = (token: string, path = "") => `/artifact-files/${token}/${path}`;

describe("artifact file grants", () => {
  it("grants a member only while they still reach the artifact", async () => {
    const artifact = made("workspace");
    const token = signFiles(key, {
      artifactId: artifact.id,
      version: 1,
      userId: "u2",
    });
    expect((await app.request(urlOf(token))).status).toBe(200);

    setVisibility(database.db, artifact.id, "private");
    expect((await app.request(urlOf(token))).status).toBe(404);
  });

  it("cuts a member's grant when they leave the workspace", async () => {
    const artifact = made("workspace");
    const token = signFiles(key, {
      artifactId: artifact.id,
      version: 1,
      userId: "u2",
    });
    expect((await app.request(urlOf(token))).status).toBe(200);
    database.db.run("DELETE FROM member WHERE id = 'm2'");
    expect((await app.request(urlOf(token))).status).toBe(404);
  });

  it("keeps a public grant only while the artifact stays public", async () => {
    const artifact = made("public");
    const token = signFiles(key, {
      artifactId: artifact.id,
      version: 1,
      public: true,
    });
    expect((await app.request(urlOf(token))).status).toBe(200);
    setVisibility(database.db, artifact.id, "private");
    expect((await app.request(urlOf(token))).status).toBe(404);
  });

  it("injects the bridge capability and refuses referrer leaks", async () => {
    const artifact = made("workspace");
    const token = signFiles(key, {
      artifactId: artifact.id,
      version: 1,
      userId: "u2",
    });
    const response = await app.request(urlOf(token));
    expect(response.status).toBe(200);
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    const body = await response.text();
    expect(body).toContain(`const bridgeToken = ${JSON.stringify(token)};`);
    expect(body).toContain(`const parentOrigin = ${JSON.stringify(origin)};`);
    expect(body).not.toContain("allow-same-origin");
  });
});
