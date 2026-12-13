import type { Upload } from "@felis/shared";
import { createContext, useContext } from "react";
import { useTranslation } from "react-i18next";
import { CloseIcon } from "../ui/close-icon.tsx";
import { fileSize } from "./uploads.ts";

/** The workspace's files by id, to name what a message carries. */
export const FilesContext = createContext<ReadonlyMap<string, Upload>>(
  new Map(),
);

/** The files a message names (attached or with #), once known. */
export function MessageFiles({ ids }: { ids: readonly string[] }) {
  const known = useContext(FilesContext);
  const files = ids.flatMap((id) => {
    const file = known.get(id);
    return file ? [file] : [];
  });
  return <Attachments files={files} />;
}

/** Files a message carries, or the draft's: each opens or downloads. */
export function Attachments({
  files,
  onRemove,
}: {
  files: Upload[];
  /** Present on the draft: removes a file before sending. */
  onRemove?: (id: string) => void;
}) {
  const { t } = useTranslation("chat");
  if (files.length === 0) return null;
  return (
    <ul
      aria-label={t("attachments.label")}
      className="mt-1 flex flex-wrap gap-2"
    >
      {files.map((file) => (
        <li
          key={file.id}
          className="flex items-center gap-2 rounded-sm border border-line bg-raised px-2.5 py-1 text-[13px]"
        >
          <a
            href={`/api/files/${encodeURIComponent(file.id)}`}
            target="_blank"
            rel="noreferrer"
            className="text-ink underline-offset-2 hover:underline"
          >
            #{file.name}
          </a>
          <span className="text-xs text-ink-3">{fileSize(file.size)}</span>
          {onRemove ? (
            <button
              type="button"
              aria-label={t("attachments.remove", { name: file.name })}
              className="text-ink-3 hover:text-danger"
              onClick={() => onRemove(file.id)}
            >
              <CloseIcon size={14} />
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
