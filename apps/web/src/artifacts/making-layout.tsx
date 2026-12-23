import { Link } from "@tanstack/react-router";
import { type CSSProperties, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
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
      className="m-round m-mk-back flex-none"
    >
      <Icon name="back" />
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
  /** What is made; on a phone it leads to the conversation it hides. */
  children: (talk: () => void) => ReactNode;
}) {
  const { t } = useTranslation("artifacts");
  const [chosen, setChosen] = useState<"conversation" | "preview">();
  const column = useColumnWidth();
  // Once made, it is what one came for.
  const tab = chosen ?? (made ? "preview" : "conversation");
  return (
    <div className="m-mkside">
      <div
        className={cn("m-mkphonebar", made && tab === "preview" && "hidden!")}
      >
        <Back workspaceId={workspaceId} />
        <span className="m-sgm" role="tablist" aria-label={t("making.label")}>
          {(["conversation", "preview"] as const).map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              onClick={() => setChosen(name)}
              className={tab === name ? "m-on" : undefined}
            >
              {t(`making.tabs.${name}`)}
            </button>
          ))}
        </span>
      </div>
      <div
        style={{ "--column": `${column.width}px` } as CSSProperties}
        className={cn(
          "m-mkconvo",
          tab !== "conversation" && "m-mk-off-convo",
          full && "m-mk-full",
        )}
      >
        <hr
          aria-orientation="vertical"
          {...column.handle}
          aria-label={t("making.resize")}
          title={t("making.resize")}
          className="m-mkgrip"
        />
        <header>
          {made ? null : <Back workspaceId={workspaceId} />}
          <h1>{made ? agent : title}</h1>
          {made ? null : <p>{agent}</p>}
        </header>
        {conversation}
      </div>
      <div
        className={cn("m-mkpreview", tab !== "preview" && "m-mk-off-preview")}
      >
        {children(() => setChosen("conversation"))}
      </div>
    </div>
  );
}
