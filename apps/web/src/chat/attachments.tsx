import type { Upload } from "@felis/shared";
import { createContext, useContext } from "react";
import { useTranslation } from "react-i18next";
import { hueFor } from "../kit/hash-hue.ts";
import { skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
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
    <ul aria-label={t("attachments.label")} className="m-files">
      {files.map((file) => (
        <li
          key={file.id}
          className="m-file"
          style={skin({ h: hueFor(kindOf(file.name)) })}
        >
          <a
            href={`/api/files/${encodeURIComponent(file.id)}`}
            target="_blank"
            rel="noreferrer"
          >
            <span className="m-pdf" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span>
              <b>{file.name}</b>
              <small>{fileSize(file.size)}</small>
            </span>
          </a>
          {onRemove ? (
            <button
              type="button"
              aria-label={t("attachments.remove", { name: file.name })}
              className="m-ig"
              onClick={() => onRemove(file.id)}
            >
              <Icon name="x" />
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

const kindOf = (name: string) => name.split(".").at(-1)?.toLowerCase() ?? "";
