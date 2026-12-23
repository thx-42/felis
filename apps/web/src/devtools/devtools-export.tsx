import type { DevtoolsTrace } from "@felis/shared";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { copyText } from "../lib/clipboard.ts";
import { cn } from "../lib/cn.ts";
import { type ExportFormat, exportJson, exportText } from "./trace-export.ts";
import { exportFileName } from "./trace-file-name.ts";

type Feedback = { error: boolean; text: string };
type ExportContent = "all" | "upTo" | "problems";

function Options({
  kind,
  setKind,
  content,
  setContent,
}: {
  kind: ExportFormat;
  setKind: (kind: ExportFormat) => void;
  content: ExportContent;
  setContent: (content: ExportContent) => void;
}) {
  const { t } = useTranslation("devtools");
  const contents: ExportContent[] = ["all", "upTo", "problems"];
  return (
    <div className="m-box">
      <div className="m-row m-wr">
        <span className="m-tx">{t("export.content")}</span>
        <fieldset className="m-set0 m-sgm" aria-label={t("export.content")}>
          {contents.map((value) => (
            <button
              key={value}
              type="button"
              className={cn(content === value && "m-on")}
              aria-pressed={content === value}
              onClick={() => setContent(value)}
            >
              {value === "upTo"
                ? t("export.upTo")
                : value === "problems"
                  ? t("export.problems")
                  : t("export.all")}
            </button>
          ))}
        </fieldset>
      </div>
      <div className="m-row">
        <span className="m-tx">{t("export.format")}</span>
        <fieldset className="m-set0 m-sgm" aria-label={t("export.format")}>
          {(["txt", "json"] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={cn(kind === value && "m-on")}
              aria-pressed={kind === value}
              onClick={() => setKind(value)}
            >
              {value === "txt" ? t("export.text") : t("export.json")}
            </button>
          ))}
        </fieldset>
      </div>
    </div>
  );
}

export function DevtoolsExport({
  trace,
  selected,
  windowTokens,
  onClose,
}: {
  trace: DevtoolsTrace;
  selected: number;
  windowTokens: number;
  onClose: () => void;
}) {
  const { t } = useTranslation("devtools");
  const [kind, setKind] = useState<ExportFormat>("txt");
  const [content, setContent] = useState<ExportContent>("all");
  const [feedback, setFeedback] = useState<Feedback | undefined>(undefined);
  const preview = useMemo(() => {
    const options = {
      windowTokens,
      ...(content === "upTo" ? { upTo: selected } : {}),
      ...(content === "problems" ? { problemsOnly: true } : {}),
    };
    return kind === "json"
      ? exportJson(trace, options)
      : exportText(trace, options);
  }, [content, kind, selected, trace, windowTokens]);
  async function copy(): Promise<void> {
    const result = await copyText(preview);
    setFeedback(
      result.ok
        ? { error: false, text: t("export.copied") }
        : { error: true, text: result.error },
    );
  }
  function download(): void {
    const type = kind === "json" ? "application/json" : "text/plain";
    const url = URL.createObjectURL(new Blob([preview], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = exportFileName(trace.title, kind);
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setFeedback({ error: false, text: t("export.downloaded") });
  }
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a pointer shortcut; Escape and the close button are the accessible way */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: see above */}
      <div className="m-veil" onClick={onClose} />
      <div
        className="m-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={t("export.title")}
      >
        <div className="m-sh">
          <h2>{t("export.title")}</h2>
          <button
            type="button"
            className="m-round"
            aria-label={t("close")}
            title={t("close")}
            onClick={onClose}
          >
            <Icon name="x" />
          </button>
        </div>
        <Options
          kind={kind}
          setKind={setKind}
          content={content}
          setContent={setContent}
        />
        <p className="m-hint2 m-exp-note">{t("export.hint")}</p>
        {feedback === undefined ? null : (
          <p
            role={feedback.error ? "alert" : "status"}
            className={cn("m-hint2", feedback.error && "m-err-text")}
          >
            {feedback.text}
          </p>
        )}
        <div className="m-exp-preview" aria-hidden="true">
          <pre className="m-cdx">{preview}</pre>
        </div>
        <div className="m-two">
          <button type="button" className="m-bt" onClick={() => void copy()}>
            {t("export.copy")}
          </button>
          <button type="button" className="m-bt m-go" onClick={download}>
            {t("export.download", { format: kind })}
          </button>
        </div>
      </div>
    </>
  );
}
