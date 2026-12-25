import { stat } from "node:fs/promises";
import type { LibraryGraph, Note, NoteLink, NoteSummary } from "@felis/shared";
import { z } from "zod";
import { AppError } from "../errors.ts";
import { assertNotDocuments } from "./documents-folder.ts";
import { changingLibrary } from "./library-lock.ts";
import {
  deleteNoteFile,
  invalid,
  type LibraryTarget,
  libraryRoot,
  listNoteFiles,
  type NoteContent,
  noteFilePath,
  readExistingHeader,
  readNoteContent,
  serializeNoteContent,
  titleOf,
  writeNoteContent,
} from "./note-file.ts";
import { linkCountsOf, readNotes } from "./notes-graph.ts";
import { resolveLink, wikilinksOf } from "./wikilinks.ts";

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
  target: LibraryTarget,
): Promise<NoteSummary[]> {
  const notes = await readNotes(dataDir, target);
  const paths = notes.map((note) => note.path);
  const counts = linkCountsOf(
    notes.map((note) => ({
      path: note.path,
      body: note.content.body,
    })),
    paths,
  );
  return notes.map((note) => ({
    ...summaryFrom(note.path, note.content),
    linkCount: counts.get(note.path) ?? 0,
  }));
}

export async function readNote(
  dataDir: string,
  target: LibraryTarget,
  path: string,
): Promise<Note> {
  const content = await readNoteContent(dataDir, target, path);
  const files = await listNoteFiles(dataDir, target);
  const paths = files.map((file) => file.path);
  const links: NoteLink[] = wikilinksOf(content.body).map((linkTarget) => ({
    target: linkTarget,
    path: resolveLink(linkTarget, paths),
  }));
  const backlinks: NoteSummary[] = [];
  for (const file of files) {
    if (file.path === path) continue;
    const other = await readNoteContent(dataDir, target, file.path);
    const pointsHere = wikilinksOf(other.body).some(
      (linkTarget) => resolveLink(linkTarget, paths) === path,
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
  target: LibraryTarget,
  input: Writing,
  unchangedSince?: number,
): Promise<NoteSummary | null> {
  const root = libraryRoot(dataDir, target);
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

/** Writes a note; `openedAt`, the version it was edited from, must be the last. */
export function writeNote(
  dataDir: string,
  target: LibraryTarget,
  input: Writing,
  openedAt?: string,
): Promise<NoteSummary> {
  return changingLibrary(dataDir, target, async () => {
    await assertNotDocuments(libraryRoot(dataDir, target), input.path);
    const stale = () =>
      new AppError("NOTE_STALE", "common:errors.noteStale", {
        params: { path: input.path },
      });
    let since: number | undefined;
    if (openedAt !== undefined && !input.create) {
      const now = await readNoteContent(dataDir, target, input.path);
      if (summaryFrom(input.path, now).updatedAt !== openedAt) throw stale();
      since = now.mtimeMs;
    }
    const saved = await write(dataDir, target, input, since);
    if (!saved && since !== undefined) throw stale();
    if (!saved) throw invalid("noteWriteFailed", { path: input.path });
    return saved;
  });
}

async function contentOrNone(
  dataDir: string,
  target: LibraryTarget,
  path: string,
): Promise<NoteContent | undefined> {
  try {
    return await readNoteContent(dataDir, target, path);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOTE_NOT_FOUND") return;
    throw error;
  }
}

/** Adds a paragraph to a note, or creates it: no other change gets between. */
export function appendNote(
  dataDir: string,
  target: LibraryTarget,
  input: { path: string; content: string; by: string },
): Promise<NoteSummary> {
  const { path, content, by } = input;
  return changingLibrary(dataDir, target, async () => {
    await assertNotDocuments(libraryRoot(dataDir, target), path);
    // Again if it was edited outside felis (Obsidian, a sync) meanwhile.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const before = await contentOrNone(dataDir, target, path);
      const old = before?.body.trimEnd();
      const body = old ? `${old}\n\n${content}` : content;
      const saved = await write(
        dataDir,
        target,
        { path, body, by, create: !before },
        before?.mtimeMs,
      );
      if (saved) return saved;
    }
    throw invalid("noteWriteFailed", { path });
  });
}

export function deleteNote(
  dataDir: string,
  target: LibraryTarget,
  path: string,
): Promise<void> {
  return changingLibrary(dataDir, target, async () => {
    const root = libraryRoot(dataDir, target);
    await assertNotDocuments(root, path);
    await deleteNoteFile(root, path);
  });
}

export async function noteGraph(
  dataDir: string,
  target: LibraryTarget,
  path: string,
): Promise<LibraryGraph> {
  const note = await readNote(dataDir, target, path);
  type Node = {
    id: string;
    path: string | null;
    title: string;
    kind: "note";
  };
  const nodes = new Map<string, Node>();
  const edges = new Map<string, { from: string; to: string }>();
  const addNode = (node: Node) => {
    nodes.set(node.id, node);
  };
  const addEdge = (from: string, to: string) => {
    edges.set(`${from}\u0000${to}`, { from, to });
  };
  addNode({
    id: note.title,
    path: note.path,
    title: note.title,
    kind: "note",
  });
  for (const link of note.links) {
    const title = link.path === null ? link.target : titleOf(link.path);
    addNode({ id: title, path: link.path, title, kind: "note" });
    addEdge(note.title, title);
  }
  for (const backlink of note.backlinks) {
    addNode({
      id: backlink.title,
      path: backlink.path,
      title: backlink.title,
      kind: "note",
    });
    addEdge(backlink.title, note.title);
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}
