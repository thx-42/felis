import type { ArtifactSummary } from "@felis/shared";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { buildOf } from "../artifacts/app/app-builds.ts";
import { migrationsOf } from "../artifacts/app/app-source.ts";
import { appDatabaseFile, runBackend } from "../artifacts/app/backend.ts";
import {
  backendLimits,
  type Caller,
} from "../artifacts/app/backend-protocol.ts";
import { readFiles } from "../artifacts/artifact-store.ts";
import { user } from "../db/auth-schema.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";

export const callBodySchema = z.strictObject({
  name: z.string().regex(/^[A-Za-z_$][\w$]{0,99}$/),
  input: z.json().optional(),
  /** From a thumbnail: answered, and nothing of it is kept. */
  dry: z.boolean().default(false),
});

/** Calls a minute an app takes from visitors without an account. */
const visitorCalls = 300;
let minute = { at: 0, calls: new Map<string, number>() };

function countVisitor(artifactId: string): void {
  const at = Math.floor(Date.now() / 60_000);
  if (minute.at !== at) minute = { at, calls: new Map() };
  const calls = (minute.calls.get(artifactId) ?? 0) + 1;
  minute.calls.set(artifactId, calls);
  if (calls > visitorCalls) {
    throw new AppError("ARTIFACT_BUSY", "artifacts:errors.busy");
  }
}

function callerOf(db: Database, userId: string | undefined): Caller {
  if (userId === undefined) return null;
  const found = db
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(eq(user.id, userId))
    .get();
  return found ?? null;
}

/**
 * `felis.api.<name>(input)` (D-235): a function of the app's own server, for
 * whoever reaches the app. What it refuses comes back in its own words.
 */
export async function callArtifact(
  { db, dataDir }: { db: Database; dataDir: string },
  found: ArtifactSummary,
  userId: string | undefined,
  { name, input, dry }: z.infer<typeof callBodySchema>,
) {
  const text = JSON.stringify(input ?? null);
  if (Buffer.byteLength(text) > backendLimits.inputBytes) {
    throw new AppError(
      "ARTIFACT_VALUE_TOO_LARGE",
      "artifacts:errors.valueTooLarge",
      { params: { max: backendLimits.inputBytes } },
    );
  }
  if (userId === undefined) countVisitor(found.id);
  const server = (await buildOf(db, found.id, found.version))?.server;
  if (!server) throw new AppError("NOT_FOUND", "artifacts:errors.noServer");
  const { value, error } = await runBackend({
    file: await appDatabaseFile(dataDir, found.id),
    server,
    migrations: migrationsOf(readFiles(db, found.id, found.version)),
    call: { name, input: text, user: callerOf(db, userId) },
    dry,
  });
  return error === undefined
    ? { value: JSON.parse(value ?? "null") as unknown }
    : { error };
}
