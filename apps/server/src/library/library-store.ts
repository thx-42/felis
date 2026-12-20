import { stat } from "node:fs/promises";
import type { LibraryGraph, Note, NoteLink, NoteSummary } from "@felis/shared";
import { z } from "zod";
import { AppError } from "../errors.ts";
import { changingLibrary } from "./library-lock.ts";
import { assertNotDocuments } from "./note-errors.ts";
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
  const files = await listNoteFiles(dataDir, target);
  return Promise.all(
    files.map(async (file) => {
      const content = await readNoteContent(dataDir, target, file.path);
      return summaryFrom(file.path, content);
    }),
  );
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

export function writeNote(
  dataDir: string,
  target: LibraryTarget,
  input: Writing,
): Promise<NoteSummary> {
  assertNotDocuments(input.path);
  return changingLibrary(dataDir, target, async () => {
    const saved = await write(dataDir, target, input);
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
  assertNotDocuments(path);
  return changingLibrary(dataDir, target, async () => {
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
  assertNotDocuments(path);
  return changingLibrary(dataDir, target, () =>
    deleteNoteFile(libraryRoot(dataDir, target), path),
  );
}

export async function noteGraph(
  dataDir: string,
  target: LibraryTarget,
  path: string,
): Promise<LibraryGraph> {
  const note = await readNote(dataDir, target, path);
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
