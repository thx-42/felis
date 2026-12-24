import { Chunk } from "@codemirror/merge";
import { Text } from "@codemirror/state";
import type { ArtifactFile } from "@felis/shared";

export type ChangedFile = {
  path: string;
  content: string;
  /** What it was at the version before, when it was there. */
  before: string | undefined;
  state: "new" | "gone" | "changed" | "same";
  added: number;
  removed: number;
};

const textOf = (content: string) => Text.of(content.split("\n"));

const linesIn = (text: Text, from: number, end: number, empty: boolean) =>
  empty ? 0 : text.lineAt(end).number - text.lineAt(from).number + 1;

/** How many lines came and went between two contents. */
export function countLines(before: string, after: string) {
  // With a line break at the end of both, a line added last is only an addition.
  const [old, now] = [textOf(`${before}\n`), textOf(`${after}\n`)];
  let [added, removed] = [0, 0];
  for (const chunk of Chunk.build(old, now)) {
    const { fromA, toA, endA, fromB, toB, endB } = chunk;
    removed += linesIn(old, fromA, endA, fromA === toA);
    added += linesIn(now, fromB, endB, fromB === toB);
  }
  return { added, removed };
}

/**
 * A version's files against those of the version before: what is new, what
 * moved, what went. Without a version before, nothing is said to have changed.
 */
export function changedFiles(
  files: readonly ArtifactFile[],
  previous: readonly ArtifactFile[] | undefined,
): ChangedFile[] {
  const old = new Map(previous?.map((file) => [file.path, file.content]));
  const here = files.map(({ path, content }): ChangedFile => {
    const before = old.get(path);
    if (previous === undefined || before === content)
      return { path, content, before, state: "same", added: 0, removed: 0 };
    if (before === undefined) {
      const added = textOf(content).lines;
      return { path, content, before, state: "new", added, removed: 0 };
    }
    const counts = countLines(before, content);
    return { path, content, before, state: "changed", ...counts };
  });
  const paths = new Set(files.map((file) => file.path));
  const gone = (previous ?? [])
    .filter((file) => !paths.has(file.path))
    .map(
      ({ path, content }): ChangedFile => ({
        path,
        content,
        before: content,
        state: "gone",
        added: 0,
        removed: textOf(content).lines,
      }),
    );
  return [...here, ...gone];
}
