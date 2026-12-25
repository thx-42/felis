import "@github/markdown-toolbar-element";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";

const modes = ["write", "split", "preview"] as const;
type Mode = (typeof modes)[number];

/** Each button of the toolbar: its element, its face and its name. */
const tools = [
  { Tag: "md-header", level: "1", face: "H1", key: "h1" },
  { Tag: "md-header", level: "2", face: "H2", key: "h2" },
  { Tag: "md-header", level: "3", face: "H3", key: "h3" },
  { Tag: "md-bold", face: "B", key: "bold", look: "font-bold" },
  { Tag: "md-italic", face: "I", key: "italic", look: "italic" },
  { Tag: "md-strikethrough", face: "S", key: "strike", look: "line-through" },
  { Tag: "md-unordered-list", face: "•", key: "bullets" },
  { Tag: "md-ordered-list", face: "1.", key: "numbers" },
  { Tag: "md-task-list", face: "☑", key: "tasks" },
  { Tag: "md-quote", face: "❝", key: "quote" },
  { Tag: "md-code", face: "<>", key: "code", look: "font-mono" },
  { Tag: "md-link", face: "🔗", key: "link" },
] as const;

function Toolbar({ target }: { target: string }) {
  const { t } = useTranslation("rooms");
  return (
    <markdown-toolbar for={target} className="m-ntb mb-0!">
      {tools.map(({ Tag, face, key, ...rest }) => (
        <Tag
          key={key}
          // The elements only name themselves buttons in some of their kinds.
          role="button"
          {...("level" in rest ? { level: rest.level } : {})}
          aria-label={t(`notes.editor.tools.${key}`)}
          title={t(`notes.editor.tools.${key}`)}
          className={cn(
            "m-bt m-sm flex cursor-pointer select-none items-center justify-center",
            "look" in rest && rest.look,
          )}
        >
          {face}
        </Tag>
      ))}
    </markdown-toolbar>
  );
}

function ModeSwitch({
  mode,
  onChange,
}: {
  mode: Mode;
  onChange: (mode: Mode) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="seg ml-auto">
      {modes.map((entry) => (
        <button
          key={entry}
          type="button"
          aria-pressed={entry === mode}
          onClick={() => onChange(entry)}
          className={cn("text-xs", entry === mode && "on")}
        >
          {t(`notes.editor.modes.${entry}`)}
        </button>
      ))}
    </div>
  );
}

/** Markdown written with its toolbar, beside what it renders. */
export function MarkdownEditor({
  label,
  value,
  onChange,
  preview,
  maxLength,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  preview: (value: string) => ReactNode;
  maxLength?: number;
  placeholder?: string;
}) {
  const id = useId();
  const [mode, setMode] = useState<Mode>("split");
  return (
    <div className="flex min-h-[60vh] flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {mode === "preview" ? null : <Toolbar target={id} />}
        <ModeSwitch mode={mode} onChange={setMode} />
      </div>
      <div
        className={cn(
          "grid min-h-0 flex-1 auto-rows-fr gap-2",
          mode === "split" && "lg:grid-cols-2",
        )}
      >
        <textarea
          id={id}
          aria-label={label}
          value={value}
          maxLength={maxLength}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          className={cn(
            "textarea min-h-64 w-full resize-none p-[13px] font-mono text-sm",
            mode === "preview" && "hidden",
          )}
        />
        {mode === "write" ? null : (
          <section
            aria-label={label}
            className="min-h-64 overflow-auto m-pan m-md mb-0!"
          >
            {preview(value)}
          </section>
        )}
      </div>
    </div>
  );
}
