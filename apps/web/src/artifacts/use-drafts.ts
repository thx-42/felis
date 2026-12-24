import { useState } from "react";

/** What was typed in the code and not saved, by file, over one version. */
type Draft = { version: number; files: ReadonlyMap<string, string> };

/**
 * The unsaved code of an artifact. Kept above the tabs, so that a look at the
 * preview loses nothing.
 */
export function useDrafts() {
  const [draft, setDraft] = useState<Draft>();
  return {
    draft,
    write: (version: number, path: string, text: string, saved: string) =>
      setDraft((before) => {
        const files = new Map(before?.files);
        if (text === saved) files.delete(path);
        else files.set(path, text);
        // Saving names the version first typed over: a newer one is a conflict.
        return files.size === 0
          ? undefined
          : { version: before?.version ?? version, files };
      }),
    drop: () => setDraft(undefined),
  };
}
export type Drafts = ReturnType<typeof useDrafts>;
