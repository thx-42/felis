import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import type { ChangedFile } from "./file-changes.ts";

/** What a file gained and lost, or that it is new. */
function Counts({ file }: { file: ChangedFile }) {
  const { t } = useTranslation("artifacts");
  if (file.state === "same") return null;
  if (file.state === "new")
    return <span className="m-cdnew">{t("code.new")}</span>;
  return (
    <span className="m-ad">
      {file.added > 0 ? (
        <b
          className="m-plus"
          role="img"
          aria-label={t("code.added", { count: file.added })}
        >
          +{file.added}
        </b>
      ) : null}
      {file.removed > 0 ? (
        <b
          className="m-mns"
          role="img"
          aria-label={t("code.removed", { count: file.removed })}
        >
          −{file.removed}
        </b>
      ) : null}
    </span>
  );
}

/** Its name first: a long folder must not hide it. */
function FileName({ path }: { path: string }) {
  const cut = path.lastIndexOf("/") + 1;
  return (
    <span>
      {path.slice(cut)}
      {cut > 0 ? <small>{path.slice(0, cut - 1)}</small> : null}
    </span>
  );
}

/** The files of a version, each with what changed since the one before. */
export function CodeFiles({
  files,
  previous,
  shown,
  edited,
  onOpen,
}: {
  files: readonly ChangedFile[];
  /** The version they are compared with. */
  previous: number | undefined;
  shown: string | undefined;
  /** Typed in, not saved. */
  edited: (path: string) => boolean;
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation("artifacts");
  return (
    <nav className="m-cdside" aria-label={t("code.files")}>
      <p>
        {previous === undefined
          ? t("code.files")
          : t("code.since", { version: previous })}
      </p>
      {files.map((file) => (
        <button
          key={file.path}
          type="button"
          aria-current={file.path === shown ? "true" : undefined}
          title={file.path}
          onClick={() => onOpen(file.path)}
          className={cn(
            file.path === shown && "m-on",
            file.state === "gone" && "m-gone",
          )}
        >
          <FileName path={file.path} />
          {edited(file.path) ? (
            <span
              className="m-dot"
              role="img"
              aria-label={t("code.unsaved")}
              title={t("code.unsaved")}
            />
          ) : null}
          <Counts file={file} />
        </button>
      ))}
    </nav>
  );
}
