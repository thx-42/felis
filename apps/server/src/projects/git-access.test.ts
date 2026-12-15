import { randomBytes } from "node:crypto";
import { createProjectSchema, type GitCredentialAsk } from "@felis/shared";
import { eq } from "drizzle-orm";
import pino from "pino";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SpawnerLink } from "../computers/link.ts";
import { project as projectTable, workspace } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { ensureLocalMachine } from "../machines/local-machine.ts";
import { personWithItem } from "../safe/testing-items.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { createVault } from "../vault/vault.ts";
import { createGitAccess, type GitAccess } from "./git-access.ts";
import { createProject } from "./project-store.ts";

const workspaceId = "ws";
const token = "ghp_secret-token-value";
const teo = "teo";
const allow = { allow: true, userId: teo };

type Sent = { machineId: string; askId: string; credential: unknown };

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let vault: ReturnType<typeof createVault>;
let sent: Sent[];
let logs: string[];

beforeEach(async () => {
  database = await createTestDatabase();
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
  ensureLocalMachine(database.db, "Ce serveur");
  vault = createVault({
    db: database.db,
    key: randomBytes(32),
    registry: createSecretRegistry(),
  });
  sent = [];
  logs = [];
});

afterEach(async () => {
  await database.cleanup();
});

/** A project on the local machine, cloned with the vault key `github` when given. */
function project(credential?: string): string {
  if (credential !== undefined) {
    personWithItem(
      { db: database.db, crypto: vault },
      {
        workspaceId,
        userId: teo,
        name: "github",
        fields: { kind: "secret", genre: "token", value: credential },
      },
    );
  }
  const source = {
    kind: "clone",
    url: "https://github.com/teo/kumo-web.git",
    ...(credential !== undefined && { credential: "{{vault:github}}" }),
  };
  const input = createProjectSchema.parse({
    name: "kumo-web",
    machineId: "local",
    source,
    size: "small",
  });
  return createProject(database.db, workspaceId, input).id;
}

function access(timeoutMs?: number): GitAccess {
  const link = (machineId: string) =>
    ({
      async request(request: { askId: string; credential: unknown }) {
        sent.push({ machineId, ...request });
        return {};
      },
    }) as unknown as SpawnerLink;
  const stream = { write: (line: string) => void logs.push(line) };
  return createGitAccess({
    db: database.db,
    vault,
    links: { of: link },
    logger: pino({ level: "debug" }, stream),
    ...(timeoutMs !== undefined && { timeoutMs }),
  });
}

function asked(projectId: string, askId = "ask-1"): GitCredentialAsk {
  return {
    type: "git.credential.ask",
    askId,
    projectId,
    protocol: "https",
    host: "github.com",
    path: "teo/kumo-web.git",
    command: "git push",
  };
}

const answers = () =>
  sent.map(({ askId, credential }) => ({ askId, credential }));

test("waits for a human, then gives the token with the GitHub user", async () => {
  const projectId = project(token);
  const git = access();
  git.ask("local", asked(projectId));
  expect(git.pending(projectId)).toMatchObject([
    { askId: "ask-1", host: "github.com", path: "teo/kumo-web.git" },
  ]);
  expect(sent).toEqual([]);

  await git.decide(projectId, "ask-1", allow);

  expect(answers()).toEqual([
    {
      askId: "ask-1",
      credential: { username: "x-access-token", password: token },
    },
  ]);
  expect(git.pending(projectId)).toEqual([]);
  await expect(git.decide(projectId, "ask-1", allow)).rejects.toMatchObject({
    code: "GIT_ASK_GONE",
  });
  expect(logs.join("")).not.toContain(token);
});

test("splits user:token at the first colon", async () => {
  const projectId = project("teo:abc:def");
  const git = access();
  git.ask("local", asked(projectId));
  await git.decide(projectId, "ask-1", allow);
  expect(answers()[0]?.credential).toEqual({
    username: "teo",
    password: "abc:def",
  });
});

test("a refusal answers null", async () => {
  const projectId = project(token);
  const git = access();
  git.ask("local", asked(projectId));
  await git.decide(projectId, "ask-1", { allow: false, userId: teo });
  expect(answers()).toEqual([{ askId: "ask-1", credential: null }]);
});

test("refuses at once an ask from a machine that does not hold the project", async () => {
  const projectId = project(token);
  const git = access();
  git.ask("other", asked(projectId));
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ machineId: "other", credential: null });
  expect(git.pending(projectId)).toEqual([]);
});

test("a click on Push allows the next matching ask without asking", async () => {
  const projectId = project(token);
  const git = access();
  git.preApprove({
    projectId,
    userId: teo,
    host: "github.com",
    path: "teo/kumo-web.git",
  });
  git.ask("local", asked(projectId));
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.credential).toEqual({
    username: "x-access-token",
    password: token,
  });
  git.ask("local", asked(projectId, "ask-2"));
  expect(git.pending(projectId)).toHaveLength(1);
  expect(logs.join("")).not.toContain(token);
});

test("a pre-approval does not allow an ask for another host or path", async () => {
  const projectId = project(token);
  const git = access();
  git.preApprove({
    projectId,
    userId: teo,
    host: "github.com",
    path: "teo/kumo-web.git",
  });
  git.ask("local", { ...asked(projectId), host: "evil.example" });
  expect(sent).toEqual([]);
  expect(git.pending(projectId)).toMatchObject([{ host: "evil.example" }]);

  git.preApprove({
    projectId,
    userId: teo,
    host: "github.com",
    path: "teo/kumo-web.git",
  });
  git.ask("local", { ...asked(projectId, "ask-2"), path: "other/repo.git" });
  expect(sent).toEqual([]);
  expect(git.pending(projectId)).toHaveLength(2);
});

test("revoking a pre-approval refuses the next ask", async () => {
  const projectId = project(token);
  const git = access();
  git.preApprove({
    projectId,
    userId: teo,
    host: "github.com",
    path: "teo/kumo-web.git",
  });
  git.revokePreApprove(projectId, teo);
  git.ask("local", asked(projectId));
  expect(sent).toEqual([]);
  expect(git.pending(projectId)).toHaveLength(1);
});

test("an ask nobody answers is refused after the delay", async () => {
  const projectId = project(token);
  const git = access(30);
  git.ask("local", asked(projectId));
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(answers()).toEqual([{ askId: "ask-1", credential: null }]);
  expect(git.pending(projectId)).toEqual([]);
});

test("a login item gives its own user, and someone else's click finds no key", async () => {
  const projectId = project();
  const ref = personWithItem(
    { db: database.db, crypto: vault },
    {
      workspaceId,
      userId: teo,
      name: "gitlab",
      fields: { kind: "login", username: "teo", password: "glpat", totp: "" },
    },
  );
  database.db
    .update(projectTable)
    .set({
      source: {
        kind: "clone",
        url: "https://gitlab.com/teo/kumo-web.git",
        credential: ref,
      },
    })
    .where(eq(projectTable.id, projectId))
    .run();
  const git = access();
  git.ask("local", asked(projectId));
  git.ask("local", asked(projectId, "ask-2"));

  await git.decide(projectId, "ask-1", allow);
  await expect(
    git.decide(projectId, "ask-2", { allow: true, userId: "stranger" }),
  ).rejects.toMatchObject({ code: "SECRET_NOT_FOUND" });

  expect(answers()).toEqual([
    { askId: "ask-1", credential: { username: "teo", password: "glpat" } },
    { askId: "ask-2", credential: null },
  ]);
});

test("a project without a key refuses and says to add one", async () => {
  const projectId = project();
  const git = access();
  git.ask("local", asked(projectId));
  await expect(git.decide(projectId, "ask-1", allow)).rejects.toMatchObject({
    code: "GIT_NO_CREDENTIAL",
  });
  expect(answers()).toEqual([{ askId: "ask-1", credential: null }]);
});
