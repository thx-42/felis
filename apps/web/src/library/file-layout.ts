import { useState } from "react";
import { z } from "zod";

/** The three ways the Files tab can show the library (D-305). */
export const filesLayouts = ["columns", "list", "grid"] as const;
export const filesLayoutSchema = z.enum(filesLayouts);
export type FilesLayout = z.infer<typeof filesLayoutSchema>;

const storageKey = "felis.library.filesLayout";

function readLayout(): FilesLayout {
  try {
    const saved = filesLayoutSchema.safeParse(localStorage.getItem(storageKey));
    return saved.success ? saved.data : "columns";
  } catch {
    return "columns";
  }
}

/** The chosen Files layout, kept in this browser across visits. */
export function useFilesLayout(): [FilesLayout, (next: FilesLayout) => void] {
  const [layout, setLayoutState] = useState<FilesLayout>(readLayout);
  const setLayout = (next: FilesLayout) => {
    setLayoutState(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // A browser that refuses storage still keeps the choice for this visit.
    }
  };
  return [layout, setLayout];
}
