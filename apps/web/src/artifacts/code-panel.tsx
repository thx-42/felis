import { useState } from "react";
import { useTranslation } from "react-i18next";
import { copyText } from "../lib/clipboard.ts";
import { elementHtml } from "./code-model.ts";
import type { Picked } from "./design-bridge.ts";
import { useArtifactFiles } from "./queries.ts";

/** The HTML of the picked element, or of its whole board, to read and copy. */
export function CodePanel({
  artifactId,
  version,
  boardFile,
  picked,
}: {
  artifactId: string;
  version: number | undefined;
  boardFile: string | undefined;
  picked: Picked | undefined;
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
    return <p className="m-panel-note">{t("design.codePanel.none")}</p>;
  }
  if (!files.data) {
    return <p className="m-panel-note">{t("panel.loading")}</p>;
  }
  const code =
    source === undefined
      ? undefined
      : picked
        ? elementHtml(source, picked.id)
        : source;
  if (code === undefined) {
    return <p className="m-panel-note">{t("design.codePanel.none")}</p>;
  }
  return (
    <div className="m-mk-code">
      <div className="m-flx">
        <small className="m-lb" style={{ margin: 0 }}>
          {picked ? t("design.codePanel.element") : t("design.codePanel.whole")}
        </small>
        <button
          type="button"
          className="m-bt m-sm"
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
      </div>
      {copyError ? (
        <p role="alert" className="m-err-text">
          {copyError}
        </p>
      ) : null}
      <pre className="m-cdx">{code}</pre>
    </div>
  );
}
