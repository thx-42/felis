import type { NotesGraph } from "@felis/shared";
import {
  type LibraryTarget,
  listNoteFiles,
  type NoteContent,
  readNoteContent,
  titleOf,
} from "./note-file.ts";
import { resolveLink, wikilinksOf } from "./wikilinks.ts";

export type ReadNote = { path: string; content: NoteContent };

/** Every note's file with its parsed header and body, read once. */
export async function readNotes(
  dataDir: string,
  target: LibraryTarget,
): Promise<ReadNote[]> {
  const files = await listNoteFiles(dataDir, target);
  return Promise.all(
    files.map(async (file) => ({
      path: file.path,
      content: await readNoteContent(dataDir, target, file.path),
    })),
  );
}

/** Links from each note to another existing note of the library. */
export function linkCountsOf(
  notes: readonly { path: string; body: string }[],
  paths: string[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const note of notes) {
    const targets = new Set<string>();
    for (const target of wikilinksOf(note.body)) {
      const resolved = resolveLink(target, paths);
      if (resolved !== null && resolved !== note.path) targets.add(resolved);
    }
    counts.set(note.path, targets.size);
  }
  return counts;
}

/** All the notes of a library and one undirected line per pair linked together. */
export async function notesGraph(
  dataDir: string,
  target: LibraryTarget,
): Promise<NotesGraph> {
  const notes = await readNotes(dataDir, target);
  const paths = notes.map((note) => note.path);
  const seen = new Set<string>();
  const edges: NotesGraph["edges"] = [];
  for (const note of notes) {
    for (const target of wikilinksOf(note.content.body)) {
      const other = resolveLink(target, paths);
      if (other === null || other === note.path) continue;
      const [from, to] =
        note.path < other ? [note.path, other] : [other, note.path];
      const key = `${from}\u0000${to}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ from, to });
    }
  }
  return {
    nodes: notes.map((note) => ({
      path: note.path,
      title: titleOf(note.path),
    })),
    edges,
  };
}
