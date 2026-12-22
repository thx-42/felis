import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";

/** The examples the field shows while it is empty, one after the other. */
function useExample(list: readonly string[]): string {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setIndex((now) => now + 1), 4000);
    return () => clearInterval(timer);
  }, []);
  return list[index % list.length] ?? "";
}

function FilePills({
  files,
  onRemove,
}: {
  files: readonly File[];
  onRemove: (file: File) => void;
}) {
  const { t } = useTranslation("projects");
  if (files.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {files.map((file) => (
        <li
          key={`${file.name}:${file.size}:${file.lastModified}`}
          className="chip h-6 gap-1 text-[12px]"
        >
          <span className="max-w-48 truncate">{file.name}</span>
          <button
            type="button"
            aria-label={t("code.plus.remove", { name: file.name })}
            onClick={() => onRemove(file)}
          >
            <CloseIcon size={12} />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The field, what goes with it under it, and what to send it with. */
export function DraftBox({
  text,
  onText,
  onSend,
  canSend,
  sendLabel,
  examples,
  files = [],
  onRemoveFile = () => undefined,
  children,
}: {
  text: string;
  onText: (text: string) => void;
  onSend: () => void;
  canSend: boolean;
  sendLabel: string;
  examples: readonly string[];
  files?: readonly File[];
  onRemoveFile?: (file: File) => void;
  /** Attach, who works, who answers. */
  children?: ReactNode;
}) {
  const { t } = useTranslation("projects");
  const example = useExample(examples);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSend();
      }}
      className="flex flex-col gap-2 rounded-xl border border-line-2 bg-surface p-3 shadow-soft focus-within:shadow-[0_0_0_3px_var(--accent-soft)]"
    >
      <FilePills files={files} onRemove={onRemoveFile} />
      <textarea
        aria-label={t("code.draft.label")}
        placeholder={example}
        // The page exists to be typed in.
        // biome-ignore lint/a11y/noAutofocus: asked for by opening a new conversation
        autoFocus
        rows={3}
        maxLength={10_000}
        value={text}
        onChange={(event) => onText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey) return;
          if (event.nativeEvent.isComposing) return;
          event.preventDefault();
          onSend();
        }}
        className="min-w-0 resize-none bg-transparent px-1 pt-1 outline-none placeholder:text-ink-3"
      />
      <div className="flex flex-wrap items-center gap-1">
        {children}
        <span className="flex-1" />
        <Button type="submit" variant="accent" disabled={!canSend}>
          {sendLabel}
        </Button>
      </div>
    </form>
  );
}
