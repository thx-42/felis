import { lstat, stat } from "node:fs/promises";
import type { LibraryGraph, Note, NoteLink, NoteSummary } from "@felis/shared";
import { z } from "zod";
import { AppError } from "../errors.ts";
import { changingLibrary } from "./library-lock.ts";
import {
  deleteNoteFile,
  exists,
  invalid,
  isNotFound,
  libraryRoot,
  listNoteFiles,
  type NoteContent,
  noteFilePath,
  notFound,
  readExistingHeader,
  readNoteContent,
  serializeNoteContent,
  titleOf,
  writeNoteContent,
} from "./note-file.ts";
import { mapWikilinks, resolveLink, wikilinksOf } from "./wikilinks.ts";

const bodySchema = z.string().max(200_000);
const authorSchema = z.string().min(1).max(200);

function modifiedByOf(header: Record<string, unknown>): string | null {
  const value = header.modified_by;
  return typeof value === "string" ? value : null;
}

function summaryOf(
  path: string,
  mtimeMs: number,
  header: Record<string, unknown>,
): NoteSummary {
  return {
    path,
    title: titleOf(path),
    updatedAt: new Date(mtimeMs).toISOString(),
    modifiedBy: modifiedByOf(header),
  };
}

function summaryFrom(path: string, content: NoteContent): NoteSummary {
  return summaryOf(path, content.mtimeMs, content.header);
}

export async function listNotes(
  dataDir: string,
  workspaceId: string,
): Promise<NoteSummary[]> {
  const files = await listNoteFiles(dataDir, workspaceId);
  return Promise.all(
    files.map(async (file) => {
      const content = await readNoteContent(dataDir, workspaceId, file.path);
      return summaryFrom(file.path, content);
    }),
  );
}

export async function readNote(
  dataDir: string,
  workspaceId: string,
  path: string,
): Promise<Note> {
  const content = await readNoteContent(dataDir, workspaceId, path);
  const files = await listNoteFiles(dataDir, workspaceId);
  const paths = files.map((file) => file.path);
  const links: NoteLink[] = wikilinksOf(content.body).map((target) => ({
    target,
    path: resolveLink(target, paths),
  }));
  const backlinks: NoteSummary[] = [];
  for (const file of files) {
    if (file.path === path) continue;
    const other = await readNoteContent(dataDir, workspaceId, file.path);
    const pointsHere = wikilinksOf(other.body).some(
      (target) => resolveLink(target, paths) === path,
    );
    if (pointsHere) backlinks.push(summaryFrom(file.path, other));
  }
  return {
    ...summaryFrom(path, content),
    body: content.body,
    backlinks,
    links,
  };
}

type Writing = { path: string; body: string; by: string; create?: boolean };

/** Writes a note; the caller holds the library. Null if it changed meanwhile. */
async function write(
  dataDir: string,
  workspaceId: string,
  input: Writing,
  unchangedSince?: number,
): Promise<NoteSummary | null> {
  const root = libraryRoot(dataDir, workspaceId);
  const filePath = noteFilePath(root, input.path);
  if (!bodySchema.safeParse(input.body).success) {
    throw invalid("noteTooLarge", { path: input.path });
  }
  if (!authorSchema.safeParse(input.by).success) {
    throw invalid("noteInvalidAuthor", { path: input.path });
  }
  const header = {
    ...(input.create ? {} : await readExistingHeader(root, input.path)),
    modified_by: input.by,
  };
  const written = await writeNoteContent(
    root,
    input.path,
    serializeNoteContent(header, input.body),
    input.create ? "new" : unchangedSince,
  );
  if (!written) return null;
  let info: Awaited<ReturnType<typeof stat>>;
  try {
    info = await stat(filePath);
  } catch (cause) {
    throw invalid("noteUnreadable", { path: input.path }, cause);
  }
  return summaryOf(input.path, info.mtimeMs, header);
}

export function writeNote(
  dataDir: string,
  workspaceId: string,
  input: Writing,
): Promise<NoteSummary> {
  return changingLibrary(dataDir, workspaceId, async () => {
    const saved = await write(dataDir, workspaceId, input);
    if (!saved) throw invalid("noteWriteFailed", { path: input.path });
    return saved;
  });
}

async function contentOrNone(
  dataDir: string,
  workspaceId: string,
  path: string,
): Promise<NoteContent | undefined> {
  try {
    return await readNoteContent(dataDir, workspaceId, path);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOTE_NOT_FOUND") return;
    throw error;
  }
}

/** Adds a paragraph to a note, or creates it: no other change gets between. */
export function appendNote(
  dataDir: string,
  workspaceId: string,
  input: { path: string; content: string; by: string },
): Promise<NoteSummary> {
  const { path, content, by } = input;
  return changingLibrary(dataDir, workspaceId, async () => {
    // Again if it was edited outside felis (Obsidian, a sync) meanwhile.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const before = await contentOrNone(dataDir, workspaceId, path);
      const old = before?.body.trimEnd();
      const body = old ? `${old}\n\n${content}` : content;
      const saved = await write(
        dataDir,
        workspaceId,
        { path, body, by, create: !before },
        before?.mtimeMs,
      );
      if (saved) return saved;
    }
    throw invalid("noteWriteFailed", { path });
  });
}

function replacedInner(
  inner: string,
  from: string,
  to: string,
  oldPaths: string[],
  newPaths: string[],
): string {
  const aliasIndex = inner.indexOf("|");
  const main = aliasIndex === -1 ? inner : inner.slice(0, aliasIndex);
  const alias = aliasIndex === -1 ? "" : inner.slice(aliasIndex);
  const sectionIndex = main.indexOf("#");
  const target = sectionIndex === -1 ? main : main.slice(0, sectionIndex);
  const section = sectionIndex === -1 ? "" : main.slice(sectionIndex);
  if (resolveLink(target, oldPaths) !== from) return inner;
  // The short title only if it still names this note, not a namesake.
  const short =
    !target.includes("/") && resolveLink(titleOf(to), newPaths) === to;
  return `${short ? titleOf(to) : to}${section}${alias}`;
}

async function rewriteIncomingLinks(
  dataDir: string,
  workspaceId: string,
  from: string,
  to: string,
  oldPaths: string[],
): Promise<void> {
  const root = libraryRoot(dataDir, workspaceId);
  const newPaths = [...oldPaths.filter((path) => path !== from), to];
  for (const path of oldPaths) {
    if (path === from) continue;
    const content = await readNoteContent(dataDir, workspaceId, path);
    const body = mapWikilinks(content.body, (inner) =>
      replacedInner(inner, from, to, oldPaths, newPaths),
    );
    if (body === content.body) continue;
    await writeNoteContent(
      root,
      path,
      serializeNoteContent(content.header, body),
    );
  }
}

export function renameNote(
  dataDir: string,
  workspaceId: string,
  from: string,
  to: string,
): Promise<void> {
  return changingLibrary(dataDir, workspaceId, () =>
    rename(dataDir, workspaceId, from, to),
  );
}

async function rename(
  dataDir: string,
  workspaceId: string,
  from: string,
  to: string,
): Promise<void> {
  const root = libraryRoot(dataDir, workspaceId);
  const target = noteFilePath(root, to);
  const oldPaths = (await listNoteFiles(dataDir, workspaceId)).map(
    (file) => file.path,
  );
  if (!oldPaths.includes(from)) throw notFound(from);
  try {
    await lstat(target);
    throw exists(to);
  } catch (cause) {
    if (!isNotFound(cause)) throw cause;
  }
  const source = await readNoteContent(dataDir, workspaceId, from);
  await writeNoteContent(
    root,
    to,
    serializeNoteContent(source.header, source.body),
    "new",
  );
  await deleteNoteFile(root, from);
  await rewriteIncomingLinks(dataDir, workspaceId, from, to, oldPaths);
}

export function deleteNote(
  dataDir: string,
  workspaceId: string,
  path: string,
): Promise<void> {
  return changingLibrary(dataDir, workspaceId, () =>
    deleteNoteFile(libraryRoot(dataDir, workspaceId), path),
  );
}

export async function noteGraph(
  dataDir: string,
  workspaceId: string,
  path: string,
): Promise<LibraryGraph> {
  const note = await readNote(dataDir, workspaceId, path);
  const nodes = new Map<string, { path: string | null; title: string }>();
  const edges = new Map<string, { from: string; to: string }>();
  const addNode = (node: { path: string | null; title: string }) => {
    nodes.set(node.path ?? `missing:${node.title.toLowerCase()}`, node);
  };
  const addEdge = (from: string, to: string) => {
    edges.set(`${from}\u0000${to}`, { from, to });
  };
  addNode({ path: note.path, title: note.title });
  for (const link of note.links) {
    const node = {
      path: link.path,
      title: link.path === null ? link.target : titleOf(link.path),
    };
    addNode(node);
    addEdge(note.title, node.title);
  }
  for (const backlink of note.backlinks) {
    addNode({ path: backlink.path, title: backlink.title });
    addEdge(backlink.title, note.title);
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}
