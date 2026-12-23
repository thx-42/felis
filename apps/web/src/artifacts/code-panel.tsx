import { useState } from "react";
import { useTranslation } from "react-i18next";
import { copyText } from "../lib/clipboard.ts";
import { elementHtml } from "./code-model.ts";
import type { Picked } from "./design-bridge.ts";
import { type DrawPng, ExportMenu } from "./export-menu.tsx";
import { useArtifactFiles } from "./queries.ts";

/** The HTML of the picked element, or of its whole board, to read and copy. */
export function CodePanel({
  artifactId,
  title,
  version,
  boardFile,
  boards,
  picked,
  png,
}: {
  artifactId: string;
  title: string;
  version: number | undefined;
  boardFile: string | undefined;
  boards: string[];
  picked: Picked | undefined;
  png: DrawPng;
}) {
  const { t } = useTranslation("artifacts");
  const files = useArtifactFiles(
    artifactId,
    version ?? 0,
    version !== undefined,
  );
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string>();
  const file = picked?.board ?? boardFile;
  const source = files.data?.files.find((each) => each.path === file)?.content;
  if (version === undefined) {
    return <p className="t3 p-4 text-[13px]">{t("design.codePanel.none")}</p>;
  }
  if (!files.data) {
    return <p className="t3 p-4 text-[13px]">{t("panel.loading")}</p>;
  }
  const code =
    source === undefined
      ? undefined
      : picked
        ? elementHtml(source, picked.id)
        : source;
  if (code === undefined) {
    return <p className="t3 p-4 text-[13px]">{t("design.codePanel.none")}</p>;
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
      <div className="flex items-center justify-between gap-2">
        <b className="eyebrow">
          {picked ? t("design.codePanel.element") : t("design.codePanel.whole")}
        </b>
        <span className="flex items-center gap-1">
          <ExportMenu
            title={title}
            file={file}
            source={source}
            files={files.data.files}
            boards={boards}
            png={png}
          />
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              void copyText(code).then((result) => {
                if (!result.ok) {
                  setCopied(false);
                  setCopyError(result.error);
                  return;
                }
                setCopyError(undefined);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
          >
            {copied ? t("design.codePanel.copied") : t("design.codePanel.copy")}
          </button>
        </span>
      </div>
      {copyError ? (
        <p role="alert" className="text-xs text-danger">
          {copyError}
        </p>
      ) : null}
      <pre className="mono min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words rounded-sm bg-bg p-3 text-xs leading-relaxed">
        {code}
      </pre>
    </div>
  );
}
