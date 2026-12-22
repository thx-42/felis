import { z } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { MemoryTab } from "../memory/memory-tab.tsx";
import { SessionsTab } from "../sessions/sessions-tab.tsx";
import { SpaceIcon } from "../workflows/space-icon.tsx";
import { DossiersTab } from "./dossiers-tab.tsx";
import { FilesTab } from "./files-tab.tsx";
import { HeaderSlotProvider } from "./library-header.tsx";
import { LinksTab } from "./links-tab.tsx";
import { NotesTab } from "./notes-tab.tsx";
import { SkillsTab } from "./skills-tab.tsx";

const tabs = [
  "notes",
  "files",
  "links",
  "dossiers",
  "memory",
  "skills",
  "sessions",
] as const;
export type LibraryTab = (typeof tabs)[number];

/** `tab`: notes, files, links, memory, skills or sessions; `note`/`file`/`skill`: what is open. */
export const librarySearchSchema = z.object({
  tab: z.enum(tabs).optional().catch(undefined),
  note: z.string().optional().catch(undefined),
  /** The open file of the Files tab. */
  file: z.string().optional().catch(undefined),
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
  file,
  agent,
  skill,
  q,
}: {
  workspaceId: string;
  tab: LibraryTab;
  note: string | undefined;
  file?: string | undefined;
  agent?: string | undefined;
  skill: string | undefined;
  q?: string | undefined;
}) {
  const { t } = useTranslation("rooms");
  const [actions, setActions] = useState<HTMLElement | null>(null);
  return (
    <HeaderSlotProvider value={actions}>
      <div className="flex min-h-0 flex-1 flex-col">
        <header className="flex min-h-14 flex-none flex-wrap items-center gap-x-3.5 gap-y-2 border-b border-line px-4 py-2 md:px-5">
          <h1 className="text-[18px] font-semibold tracking-tight">
            {t("library.title")}
          </h1>
          <nav aria-label={t("library.tabsLabel")} className="seg">
            {tabs.map((entry) => (
              <TabLink
                key={entry}
                workspaceId={workspaceId}
                tab={entry}
                current={entry === tab}
              />
            ))}
            <Link
              to="/w/$workspaceId/safe"
              params={{ workspaceId }}
              className="no-underline"
            >
              <SpaceIcon space="safe" />
              {t("library.tabs.vault")}
            </Link>
          </nav>
          <span className="flex-1" />
          <div
            ref={setActions}
            className="flex items-center gap-1.5 max-md:flex-wrap"
          />
        </header>
        {tab === "sessions" ? (
          <SessionsTab key={q} workspaceId={workspaceId} searched={q} />
        ) : tab === "memory" ? (
          <MemoryTab workspaceId={workspaceId} />
        ) : tab === "skills" ? (
          <SkillsTab workspaceId={workspaceId} skill={skill} />
        ) : tab === "links" ? (
          <LinksTab workspaceId={workspaceId} />
        ) : tab === "dossiers" ? (
          <DossiersTab workspaceId={workspaceId} />
        ) : tab === "files" ? (
          <FilesTab workspaceId={workspaceId} file={file} />
        ) : (
          <NotesTab workspaceId={workspaceId} note={note} agent={agent} />
        )}
      </div>
    </HeaderSlotProvider>
  );
}
