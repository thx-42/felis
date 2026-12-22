import { lstat } from "node:fs/promises";
import { assertNotDocuments } from "./documents-folder.ts";
import { changingLibrary } from "./library-lock.ts";
import {
  deleteNoteFile,
  exists,
  isNotFound,
  type LibraryTarget,
  libraryRoot,
  listNoteFiles,
  noteFilePath,
  notFound,
  readNoteContent,
  serializeNoteContent,
  titleOf,
  writeNoteContent,
} from "./note-file.ts";
import { mapWikilinks, resolveLink } from "./wikilinks.ts";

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
  target: LibraryTarget,
  from: string,
  to: string,
  oldPaths: string[],
): Promise<void> {
  const root = libraryRoot(dataDir, target);
  const newPaths = [...oldPaths.filter((path) => path !== from), to];
  for (const path of oldPaths) {
    if (path === from) continue;
    const content = await readNoteContent(dataDir, target, path);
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
  target: LibraryTarget,
  from: string,
  to: string,
): Promise<void> {
  return changingLibrary(dataDir, target, () =>
    rename(dataDir, target, from, to),
  );
}

async function rename(
  dataDir: string,
  target: LibraryTarget,
  from: string,
  to: string,
): Promise<void> {
  const root = libraryRoot(dataDir, target);
  await assertNotDocuments(root, from);
  await assertNotDocuments(root, to);
  const fileTarget = noteFilePath(root, to);
  const oldPaths = (await listNoteFiles(dataDir, target)).map(
    (file) => file.path,
  );
  if (!oldPaths.includes(from)) throw notFound(from);
  try {
    await lstat(fileTarget);
    throw exists(to);
  } catch (cause) {
    if (!isNotFound(cause)) throw cause;
  }
  const source = await readNoteContent(dataDir, target, from);
  // Its links to itself follow it too.
  const newPaths = [...oldPaths.filter((path) => path !== from), to];
  const body = mapWikilinks(source.body, (inner) =>
    replacedInner(inner, from, to, oldPaths, newPaths),
  );
  await writeNoteContent(
    root,
    to,
    serializeNoteContent(source.header, body),
    "new",
  );
  await deleteNoteFile(root, from);
  await rewriteIncomingLinks(dataDir, target, from, to, oldPaths);
}
