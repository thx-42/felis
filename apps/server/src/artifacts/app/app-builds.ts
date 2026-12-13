import { existsSync } from "node:fs";
import type { ArtifactFile } from "@felis/shared";
import { eq } from "drizzle-orm";
import { artifact, artifactBuild } from "../../db/artifact-schema.ts";
import type { Database } from "../../db/database.ts";
import { readFiles } from "../artifact-store.ts";
import { PageProblems } from "../page-check.ts";
import { appEntry, migrationsOf, serverEntry } from "./app-source.ts";
import { appDatabaseFile, runBackend } from "./backend.ts";
import { type AppBuild, buildApp } from "./build-app.ts";

const needsBuild = (files: readonly ArtifactFile[]) =>
  files.some((file) => file.path === appEntry || file.path === serverEntry);

/**
 * Compiles the files of a version about to be published, and starts its
 * server once on the app's own tables without keeping anything. What fails is
 * refused, for the agent to fix (D-125).
 */
export async function checkedBuild(
  files: readonly ArtifactFile[],
  where: { dataDir: string | undefined; artifactId?: string },
): Promise<AppBuild | undefined> {
  if (!needsBuild(files)) return undefined;
  const built = await buildApp(files);
  if (!built.ok) throw new PageProblems(built.problems);
  if (built.build.server !== null) {
    const file =
      where.dataDir === undefined || where.artifactId === undefined
        ? null
        : await appDatabaseFile(where.dataDir, where.artifactId);
    const { error } = await runBackend({
      file: file !== null && existsSync(file) ? file : null,
      server: built.build.server,
      migrations: migrationsOf(files),
      call: null,
      dry: true,
    });
    if (error !== undefined) {
      throw new PageProblems([
        { key: "artifacts:check.server", params: { detail: error } },
      ]);
    }
  }
  return built.build;
}

/** Keeps the build of an artifact's current version, and only that one. */
export function saveBuild(
  db: Database,
  artifactId: string,
  version: number,
  build: AppBuild,
): void {
  db.insert(artifactBuild)
    .values({ artifactId, version, ...build })
    .onConflictDoUpdate({
      target: artifactBuild.artifactId,
      set: { version, ...build },
    })
    .run();
}

/** Builds under way: a page asks for its script and its style at once. */
const underWay = new Map<string, Promise<AppBuild | undefined>>();
/** The last earlier version looked at: rebuilt, it is not kept in the base. */
let earlier: { key: string; build: AppBuild } | undefined;

async function rebuild(
  db: Database,
  artifactId: string,
  version: number,
  key: string,
): Promise<AppBuild | undefined> {
  const files = readFiles(db, artifactId, version);
  if (!needsBuild(files)) return undefined;
  const built = await buildApp(files);
  // It compiled when it was published: npm cannot be reached now.
  if (!built.ok) throw new PageProblems(built.problems);
  const current = db
    .select({ version: artifact.version })
    .from(artifact)
    .where(eq(artifact.id, artifactId))
    .get()?.version;
  if (current === version) saveBuild(db, artifactId, version, built.build);
  else earlier = { key, build: built.build };
  return built.build;
}

/** A version's build: kept, or made again from its sources. */
export async function buildOf(
  db: Database,
  artifactId: string,
  version: number,
): Promise<AppBuild | undefined> {
  const kept = db
    .select()
    .from(artifactBuild)
    .where(eq(artifactBuild.artifactId, artifactId))
    .get();
  if (kept?.version === version) return kept;
  const key = `${artifactId}:${version}`;
  if (earlier?.key === key) return earlier.build;
  const making =
    underWay.get(key) ??
    rebuild(db, artifactId, version, key).finally(() => underWay.delete(key));
  underWay.set(key, making);
  return making;
}
