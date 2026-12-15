import { createHash } from "node:crypto";
import {
  type ProjectFile,
  type ProjectTree,
  projectFileSchema,
  projectPathSchema,
  projectTreeSchema,
  type SavedProjectFile,
  type SaveProjectFile,
  savedProjectFileSchema,
} from "@felis/shared";
import { merge } from "node-diff3";
import type { SpawnerLink } from "../computers/link.ts";
import { AppError } from "../errors.ts";

type Link = Pick<SpawnerLink, "request">;

/** The tree stops at this many files; search reaches the rest. */
const FILE_LIMIT = 5000;
const READ_BYTES = 1_000_000;
const TREE_TIMEOUT_MS = 30_000;
const DETAIL_LENGTH = 500;
const CACHE_SIZE = 200;

const GIT_TREE = "git ls-files --cached --others --exclude-standard -z";
const FIND_TREE = "find . -type f -not -path './.git/*' -print0";

/** Contents by version, for the base a save merges against (LRU, oldest first). */
const contentsByVersion = new Map<string, string>();

function remember(version: string, content: string): void {
  contentsByVersion.delete(version);
  contentsByVersion.set(version, content);
  while (contentsByVersion.size > CACHE_SIZE) {
    const oldest = contentsByVersion.keys().next().value;
    if (oldest === undefined) break;
    contentsByVersion.delete(oldest);
  }
}

function recall(version: string): string | undefined {
  const content = contentsByVersion.get(version);
  if (content !== undefined) remember(version, content);
  return content;
}

/** A file's version: the first 16 hex digits of its UTF-8 content's SHA-256. */
export function fileVersion(content: string): string {
  return createHash("sha256")
    .update(content, "utf8")
    .digest("hex")
    .slice(0, 16);
}

function pathOf(raw: string): string {
  const parsed = projectPathSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError("INVALID_REQUEST", "projects:errors.invalidPath");
  }
  return parsed.data;
}

type TreeOutput = { stdout: string; truncated: boolean };

async function treeOf(link: Link, projectId: string): Promise<TreeOutput> {
  const git = await link.request({
    type: "project.exec",
    projectId,
    command: GIT_TREE,
    timeoutMs: TREE_TIMEOUT_MS,
  });
  if (git.exitCode === 0) {
    return { stdout: git.stdout, truncated: git.truncated };
  }
  const find = await link.request({
    type: "project.exec",
    projectId,
    command: FIND_TREE,
    timeoutMs: TREE_TIMEOUT_MS,
  });
  if (find.exitCode !== 0) {
    throw new AppError("PROJECT_FILES_FAILED", "projects:errors.treeFailed", {
      params: { detail: find.stderr.slice(-DETAIL_LENGTH) },
    });
  }
  return { stdout: find.stdout, truncated: find.truncated };
}

function validPaths(stdout: string): string[] {
  const seen = new Set<string>();
  const paths: string[] = [];
  for (const raw of stdout.split("\0")) {
    const path = raw.startsWith("./") ? raw.slice(2) : raw;
    if (path === "" || seen.has(path)) continue;
    if (!projectPathSchema.safeParse(path).success) continue;
    seen.add(path);
    paths.push(path);
  }
  return paths;
}

/** The project's files in /workspace, tracked or not ignored (D-140). */
export async function projectTree(
  link: Link,
  projectId: string,
): Promise<ProjectTree> {
  const output = await treeOf(link, projectId);
  const paths = validPaths(output.stdout);
  return projectTreeSchema.parse({
    files: paths.slice(0, FILE_LIMIT),
    truncated: output.truncated || paths.length > FILE_LIMIT,
  });
}

/** One file as the editor opens it, its content kept as a possible merge base. */
export async function readProjectFile(
  link: Link,
  projectId: string,
  path: string,
): Promise<ProjectFile> {
  const safePath = pathOf(path);
  const result = await link.request({
    type: "project.file.read",
    projectId,
    path: safePath,
    maxBytes: READ_BYTES,
  });
  const version = fileVersion(result.content);
  remember(version, result.content);
  return projectFileSchema.parse({
    path: safePath,
    content: result.content,
    version,
    truncated: result.truncated,
  });
}

/** The file now; a new file has no content yet. */
async function readForSave(
  link: Link,
  projectId: string,
  path: string,
): Promise<string> {
  try {
    const result = await link.request({
      type: "project.file.read",
      projectId,
      path,
      maxBytes: READ_BYTES,
    });
    // Written back, a partial read would cut the rest of the file.
    if (result.truncated) {
      throw new AppError(
        "PROJECT_FILE_TOO_LARGE",
        "projects:errors.fileTooLarge",
      );
    }
    remember(fileVersion(result.content), result.content);
    return result.content;
  } catch (error) {
    if (error instanceof AppError && error.code === "COMPUTER_NOT_FOUND") {
      return "";
    }
    throw error;
  }
}

function withoutLastLineBreak(text: string): string {
  return text.endsWith("\n") ? text.slice(0, -1) : text;
}

/** Both sides, with Git's conflict markers, when no common base is known. */
function conflictText(ours: string, theirs: string): string {
  return `<<<<<<<\n${withoutLastLineBreak(ours)}\n=======\n${withoutLastLineBreak(theirs)}\n>>>>>>>\n`;
}

function mergeText(
  ours: string,
  base: string,
  theirs: string,
): { content: string; conflict: boolean } {
  const merged = merge(ours, base, theirs, { stringSeparator: "\n" });
  return { content: merged.result.join("\n"), conflict: merged.conflict };
}

/** Saves in progress, by project and path: each reads what the last wrote. */
const saving = new Map<string, Promise<unknown>>();

/** Saves a buffer, merging with what changed in the file since `baseVersion` (D-140). */
export function saveProjectFile(
  link: Link,
  projectId: string,
  path: string,
  input: SaveProjectFile,
): Promise<SavedProjectFile> {
  const key = `${projectId}\u0000${pathOf(path)}`;
  const before = saving.get(key) ?? Promise.resolve();
  const done = before.then(() => save(link, projectId, path, input));
  const settled = done.catch(() => undefined);
  saving.set(key, settled);
  void settled.then(() => {
    if (saving.get(key) === settled) saving.delete(key);
  });
  return done;
}

async function save(
  link: Link,
  projectId: string,
  path: string,
  input: SaveProjectFile,
): Promise<SavedProjectFile> {
  const safePath = pathOf(path);
  const current = await readForSave(link, projectId, safePath);
  let content: string;
  let outcome: SavedProjectFile["outcome"];
  // An absent or empty file has nothing to lose: no merge, no conflict.
  if (current === "" || fileVersion(current) === input.baseVersion) {
    content = input.content;
    outcome = "saved";
  } else {
    const base = recall(input.baseVersion);
    if (base === undefined) {
      content = conflictText(input.content, current);
      outcome = "conflict";
    } else {
      const merged = mergeText(input.content, base, current);
      content = merged.content;
      outcome = merged.conflict ? "conflict" : "merged";
    }
  }
  await link.request({
    type: "project.file.write",
    projectId,
    path: safePath,
    content,
  });
  const version = fileVersion(content);
  remember(version, content);
  return savedProjectFileSchema.parse({
    file: { path: safePath, content, version, truncated: false },
    outcome,
  });
}
