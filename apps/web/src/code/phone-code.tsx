import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ComposerInboxContext,
  createComposerInbox,
} from "../chat/composer-inbox.ts";
import { cn } from "../lib/cn.ts";
import { CodeMain } from "./code-main.tsx";
import { SessionInbox } from "./session-inbox.tsx";
import { SessionPanels } from "./session-panels.tsx";
import type { CodeNav, Target } from "./target.ts";

type Pane = "sessions" | "chat" | "review";
const panes: readonly Pane[] = ["sessions", "chat", "review"];

/**
 * The code space on a phone: one pane at a time, projects and sessions, what
 * is open, then the review and the page. No editor and no terminal (D-185).
 */
export function PhoneCode({
  workspaceId,
  target,
  nav,
}: {
  workspaceId: string;
  target: Target | undefined;
  nav: CodeNav;
}) {
  const { t } = useTranslation("projects");
  const [shown, setShown] = useState<Pane>(
    target === undefined ? "sessions" : "chat",
  );
  const [inbox] = useState(createComposerInbox);
  // Whatever is picked is then shown.
  const picked: CodeNav = {
    onHome: () => {
      nav.onHome();
      setShown("chat");
    },
    onProjects: () => {
      nav.onProjects();
      setShown("chat");
    },
    onOpen: (next) => {
      nav.onOpen(next);
      setShown("chat");
    },
    onProject: (next) => {
      nav.onProject(next);
      setShown("chat");
    },
    onChat: (next) => {
      nav.onChat(next);
      setShown("chat");
    },
    onNew: (next, cardId, starter) => {
      nav.onNew(next, cardId, starter);
      setShown("chat");
    },
  };
  return (
    <ComposerInboxContext.Provider value={inbox}>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="seg m-2 self-stretch">
          {panes.map((pane) => (
            <button
              key={pane}
              type="button"
              aria-pressed={shown === pane}
              className={cn("flex-1 justify-center", shown === pane && "on")}
              onClick={() => setShown(pane)}
            >
              {t(`code.phone.${pane}`)}
            </button>
          ))}
        </div>
        <div className="flex min-h-0 flex-1 flex-col">
          {shown === "sessions" ? (
            <SessionInbox
              workspaceId={workspaceId}
              target={target}
              {...picked}
            />
          ) : shown === "chat" ? (
            <CodeMain workspaceId={workspaceId} target={target} nav={picked} />
          ) : target === undefined ||
            target.view === "overview" ||
            target.view === "new" ? (
            <p className="t3 p-6 text-sm">{t("code.pick")}</p>
          ) : (
            <SessionPanels
              key={target.session?.id ?? target.project.id}
              workspaceId={workspaceId}
              projectId={target.project.id}
              session={target.session}
              running={target.project.state === "running"}
              phone
              onElement={(text, label) => inbox.attach({ label, text })}
            />
          )}
        </div>
      </div>
    </ComposerInboxContext.Provider>
  );
}
