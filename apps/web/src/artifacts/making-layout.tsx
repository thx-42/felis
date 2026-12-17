import { Link } from "@tanstack/react-router";
import { type CSSProperties, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { useColumnWidth } from "./use-column-width.ts";

function Back({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("artifacts");
  return (
    <Link
      to="/w/$workspaceId/artifacts"
      params={{ workspaceId }}
      aria-label={t("making.back")}
      title={t("making.back")}
      className="icon-btn flex-none"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth={1.7}
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M15 6l-6 6 6 6"
        />
      </svg>
    </Link>
  );
}

/** The conversation beside the artifact; on a phone, one at a time. */
export function SideBySide({
  workspaceId,
  title,
  agent,
  full,
  made,
  conversation,
  children,
}: {
  workspaceId: string;
  title: string;
  agent: string;
  full: boolean;
  made: boolean;
  conversation: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation("artifacts");
  const [chosen, setChosen] = useState<"conversation" | "preview">();
  const column = useColumnWidth();
  // Once made, it is what one came for.
  const tab = chosen ?? (made ? "preview" : "conversation");
  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <div className="flex flex-none items-center gap-2 border-b border-line px-3 py-2 lg:hidden">
        <Back workspaceId={workspaceId} />
        <div className="seg">
          {(["conversation", "preview"] as const).map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={tab === name}
              onClick={() => setChosen(name)}
              className={cn(tab === name && "on")}
            >
              {t(`making.tabs.${name}`)}
            </button>
          ))}
        </div>
      </div>
      <div
        style={{ "--column": `${column.width}px` } as CSSProperties}
        className={cn(
          "relative flex min-h-0 flex-col lg:w-(--column) lg:flex-none lg:border-r lg:border-line",
          tab === "conversation" ? "max-lg:flex-1" : "max-lg:hidden",
          full && "lg:hidden",
        )}
      >
        <hr
          aria-orientation="vertical"
          {...column.handle}
          aria-label={t("making.resize")}
          title={t("making.resize")}
          className="absolute inset-y-0 -right-1 z-10 m-0 h-auto w-2 cursor-col-resize border-0 touch-none outline-none transition-colors hover:bg-accent/40 focus-visible:bg-accent/60 max-lg:hidden"
        />
        <header className="flex h-14 flex-none items-center gap-2 border-b border-line px-3 max-lg:hidden">
          <Back workspaceId={workspaceId} />
          <h1 className="min-w-0 truncate text-sm font-semibold">{title}</h1>
          <p className="t3 ml-auto flex-none text-[13px]">{agent}</p>
        </header>
        {conversation}
      </div>
      <div
        className={cn(
          "flex min-h-0 min-w-0 flex-1",
          tab === "preview" ? "" : "max-lg:hidden",
        )}
      >
        {children}
      </div>
    </div>
  );
}
