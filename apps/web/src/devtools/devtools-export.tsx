import type { DevtoolsTrace } from "@felis/shared";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { copyText } from "../lib/clipboard.ts";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { type ExportFormat, exportJson, exportText } from "./trace-export.ts";
import { exportFileName } from "./trace-file-name.ts";

const txtIcon =
  "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6";
const copyIcon = "M9 9h11v11H9zM5 15V5a2 2 0 0 1 2-2h10";
const downloadIcon = "M12 4v11M7 10l5 5 5-5M5 20h14";

type Feedback = { error: boolean; text: string };

function Header({
  kind,
  setKind,
  upToLast,
  setUpToLast,
  selected,
  onClose,
}: {
  kind: ExportFormat;
  setKind: (kind: ExportFormat) => void;
  upToLast: boolean;
  setUpToLast: (value: boolean) => void;
  selected: number;
  onClose: () => void;
}) {
  const { t } = useTranslation("devtools");
  return (
    <header className="flex flex-wrap items-center gap-2.5 border-b border-line px-4 py-3">
      <LineIcon d={txtIcon} className="size-4 flex-none text-ink-2" />
      <b className="font-semibold">{t("export.title")}</b>
      <span className="flex-1" />
      <div className="seg">
        {(["txt", "json"] as const).map((value) => (
          <button
            key={value}
            type="button"
            className={cn(kind === value && "on")}
            aria-pressed={kind === value}
            onClick={() => setKind(value)}
          >
            {value === "txt" ? t("export.text") : t("export.json")}
          </button>
        ))}
      </div>
      <div className="seg">
        <button
          type="button"
          className={cn(!upToLast && "on")}
          aria-pressed={!upToLast}
          onClick={() => setUpToLast(false)}
        >
          {t("export.all")}
        </button>
        <button
          type="button"
          className={cn(upToLast && "on")}
          aria-pressed={upToLast}
          onClick={() => setUpToLast(true)}
        >
          {t("export.upTo", { index: selected })}
        </button>
      </div>
      <button
        type="button"
        className="icon-btn"
        aria-label={t("close")}
        title={t("close")}
        onClick={onClose}
      >
        <CloseIcon />
      </button>
    </header>
  );
}

function Footer({
  kind,
  feedback,
  onCopy,
  onDownload,
}: {
  kind: ExportFormat;
  feedback: Feedback | undefined;
  onCopy: () => void;
  onDownload: () => void;
}) {
  const { t } = useTranslation("devtools");
  return (
    <footer className="flex items-center gap-3 border-t border-line px-4 py-3">
      <span className="min-w-0 flex-1 text-xs text-ink-3">
        {t("export.hint")}
      </span>
      {feedback === undefined ? null : (
        <span
          role={feedback.error ? "alert" : "status"}
          className={cn("text-xs", feedback.error ? "text-danger" : "text-ok")}
        >
          {feedback.text}
        </span>
      )}
      <Button variant="secondary" size="sm" onClick={onCopy}>
        <LineIcon d={copyIcon} className="size-4 flex-none" />
        {t("export.copy")}
      </Button>
      <Button variant="primary" size="sm" onClick={onDownload}>
        <LineIcon d={downloadIcon} className="size-4 flex-none" />
        {t("export.download", { format: kind })}
      </Button>
    </footer>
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
  const [upToLast, setUpToLast] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | undefined>(undefined);
  const preview = useMemo(() => {
    const upTo = upToLast ? selected : undefined;
    const options = { windowTokens, upTo };
    return kind === "json"
      ? exportJson(trace, options)
      : exportText(trace, options);
  }, [kind, upToLast, selected, trace, windowTokens]);
  async function copy(): Promise<void> {
    const result = await copyText(preview);
    setFeedback(
      result.ok
        ? { error: false, text: t("export.copied") }
        : { error: true, text: t("export.copyFailed") },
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
    <div className="absolute inset-0 z-20 grid place-items-center bg-black/55 p-[4vh_4vw]">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("export.title")}
        className="flex h-full w-[min(920px,100%)] flex-col overflow-hidden rounded-[var(--r-lg)] border border-line-2 bg-surface shadow-[var(--shadow-pop)]"
      >
        <Header
          kind={kind}
          setKind={setKind}
          upToLast={upToLast}
          setUpToLast={setUpToLast}
          selected={selected}
          onClose={onClose}
        />
        <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words bg-bg p-3 font-mono text-xs leading-[1.55] text-ink-2">
          {preview}
        </pre>
        <Footer
          kind={kind}
          feedback={feedback}
          onCopy={() => void copy()}
          onDownload={download}
        />
      </div>
    </div>
  );
}
