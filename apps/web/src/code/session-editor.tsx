import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useProjectEditor } from "../projects/ide/preview-queries.ts";
import { errorText } from "../settings/errors.ts";

/**
 * Where VS Code opens: the folder the session works in, so its files and
 * terminal are the session's own, not the repository's (D-171, D-172).
 */
export function editorAddress(
  entry: string,
  folder: string,
  root?: string,
): string {
  const url = new URL(entry);
  // In folder mode /workspace is a folder of the person's Mac.
  const real =
    root !== undefined &&
    (folder === "/workspace" || folder.startsWith("/workspace/"))
      ? `${root}${folder.slice("/workspace".length)}`
      : folder;
  url.searchParams.set("to", `/?folder=${encodeURIComponent(real)}`);
  return url.toString();
}

/** The real VS Code, in a frame: started once the panel is first shown. */
export function SessionEditor({
  workspaceId,
  projectId,
  folder,
}: {
  workspaceId: string;
  projectId: string;
  /** The session's folder, or `/workspace` for the project itself. */
  folder: string;
}) {
  const { t } = useTranslation("projects");
  const editor = useProjectEditor(workspaceId, projectId);
  const [src, setSrc] = useState<string | undefined>(undefined);
  const [percent, setPercent] = useState<number | undefined>(undefined);
  const { mutate } = editor;
  // One entry address per session and folder: it lives a minute and works
  // once, so a refresh of the session's data must not ask for another.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    // While the Mac downloads the editor, ask again until it is ready.
    const open = () =>
      mutate(undefined, {
        onSuccess: (opened) => {
          if (stopped) return;
          if ("installing" in opened) {
            const { done, total } = opened.installing;
            setPercent(total > 0 ? Math.floor((done / total) * 100) : 0);
            timer = setTimeout(open, 2000);
            return;
          }
          setSrc(editorAddress(opened.url, folder, opened.root));
        },
      });
    open();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [mutate, folder]);
  if (editor.isError) {
    return (
      <p role="alert" className="p-4 text-sm text-danger">
        {errorText(editor.error)}
      </p>
    );
  }
  if (src === undefined) {
    return (
      <p className="t3 p-4 text-sm">
        {percent === undefined
          ? t("code.editor.starting")
          : t("code.editor.installing", { percent })}
      </p>
    );
  }
  return (
    <iframe
      src={src}
      title={t("code.editor.frameTitle")}
      allow="clipboard-read; clipboard-write"
      className="h-full w-full border-0"
    />
  );
}
