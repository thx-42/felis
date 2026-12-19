import { z } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { MemoryTab } from "../memory/memory-tab.tsx";
import { SessionsTab } from "../sessions/sessions-tab.tsx";
import { NotesTab } from "./notes-tab.tsx";
import { SkillsTab } from "./skills-tab.tsx";

const tabs = ["notes", "memory", "skills", "sessions"] as const;
export type LibraryTab = (typeof tabs)[number];

/** `tab`: notes, memory, skills or sessions; `note`/`skill`: what is open. */
export const librarySearchSchema = z.object({
  tab: z.enum(tabs).optional().catch(undefined),
  note: z.string().optional().catch(undefined),
  /** Which personal agent's library or memory is open in one's own space. */
  agent: z.string().optional().catch(undefined),
  skill: z.string().optional().catch(undefined),
  /** What to look for in the sessions. */
  q: z.string().optional().catch(undefined),
});

function TabLink({
  workspaceId,
  tab,
  current,
}: {
  workspaceId: string;
  tab: LibraryTab;
  current: boolean;
}) {
  const { t } = useTranslation("rooms");
  return (
    <Link
      to="/w/$workspaceId/library"
      params={{ workspaceId }}
      search={{ tab }}
      aria-current={current ? "page" : undefined}
      className={cn("no-underline", current && "on")}
    >
      {t(`library.tabs.${tab}`)}
    </Link>
  );
}

/** The second brain: notes, the agents' memory and the skills (D-092). */
export function LibraryPage({
  workspaceId,
  tab,
  note,
  agent,
  skill,
  q,
}: {
  workspaceId: string;
  tab: LibraryTab;
  note: string | undefined;
  agent?: string | undefined;
  skill: string | undefined;
  q?: string | undefined;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex min-h-16 flex-none flex-wrap items-center gap-x-5 gap-y-2 border-b border-line px-4 py-2 md:px-7">
        <h1 className="h1 text-xl">{t("library.title")}</h1>
        <nav aria-label={t("library.tabsLabel")} className="seg">
          {tabs.map((entry) => (
            <TabLink
              key={entry}
              workspaceId={workspaceId}
              tab={entry}
              current={entry === tab}
            />
          ))}
        </nav>
      </header>
      {tab === "sessions" ? (
        <SessionsTab key={q} workspaceId={workspaceId} searched={q} />
      ) : tab === "memory" ? (
        <MemoryTab workspaceId={workspaceId} />
      ) : tab === "skills" ? (
        <SkillsTab workspaceId={workspaceId} skill={skill} />
      ) : (
        <NotesTab workspaceId={workspaceId} note={note} agent={agent} />
      )}
    </div>
  );
}
