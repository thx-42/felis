import { type BoardFormat, boardFormats } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

const ideas = ["tracker", "landing", "dashboard", "quiz"] as const;
const formats = ["desktop", "phone", "page", "square"] as const;

const ideaIcons = {
  tracker: "M4 6h10M4 12h7M4 18h10M18 5v14M15 16l3 3 3-3",
  landing: "M4 5h16v14H4zM4 9h16M8 13h8M10 16h4",
  dashboard: "M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6",
  quiz: "M9.5 9a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8M12 16.5h.01M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z",
} as const;

function Starter({
  title,
  hint,
  disabled = false,
  onPick,
  children,
}: {
  title: string;
  hint: string;
  disabled?: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPick}
      className="card flex min-w-0 items-center gap-3 px-3.5 py-3 text-left transition-colors hover:border-line-2 hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
    >
      <span className="grid size-10 flex-none place-items-center rounded-md border border-line bg-raised text-accent">
        {children}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium md:truncate">{title}</span>
        <span className="t3 block truncate text-xs max-md:hidden">{hint}</span>
      </span>
    </button>
  );
}

const rowClass = "grid grid-cols-2 gap-3 lg:grid-cols-4";

/** Ideas of apps: one goes into the field, to finish before sending. */
export function AppIdeas({ onIdea }: { onIdea: (text: string) => void }) {
  const { t } = useTranslation("artifacts");
  return (
    <div className={rowClass}>
      {ideas.map((idea) => (
        <Starter
          key={idea}
          title={t(`create.ideas.${idea}.title`)}
          hint={t(`create.ideas.${idea}.hint`)}
          onPick={() => onIdea(t(`create.ideas.${idea}.text`))}
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.7}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={ideaIcons[idea]} />
          </svg>
        </Starter>
      ))}
    </div>
  );
}

/** Empty designs, by the shape of their board: the editor opens at once. */
export function BlankBoards({
  disabled,
  onFormat,
}: {
  disabled: boolean;
  onFormat: (format: BoardFormat, title: string) => void;
}) {
  const { t } = useTranslation("artifacts");
  return (
    <div className={rowClass}>
      {formats.map((format) => {
        const { w, h } = boardFormats[format];
        const scale = 24 / Math.max(w, h);
        return (
          <Starter
            key={format}
            title={t(`create.formats.${format}`)}
            hint={t("create.blank", { w, h })}
            disabled={disabled}
            onPick={() => onFormat(format, t(`create.untitled.${format}`))}
          >
            <span
              className="rounded-[3px] border-[1.5px] border-current"
              style={{ width: w * scale, height: h * scale }}
            />
          </Starter>
        );
      })}
    </div>
  );
}
