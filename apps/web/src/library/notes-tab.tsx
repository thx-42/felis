import type { SidebarMember } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { MentionsProvider } from "../chat/mentions.tsx";
import { useSpace } from "../space/queries.ts";
import { NotesBrowser } from "./notes-browser.tsx";
import { OwnerChips } from "./owner-chips.tsx";
import type { LibraryScope } from "./queries.ts";

function personalAgents(members: readonly SidebarMember[]) {
  return stillHere(members).filter(
    (member): member is SidebarMember & { agentId: string } =>
      member.kind === "agent" && member.agentId !== undefined,
  );
}

function useOpenNote(workspaceId: string, agentId: string | undefined) {
  const navigate = useNavigate();
  const pick = (next: string | undefined) => {
    void navigate({
      to: "/w/$workspaceId/library",
      params: { workspaceId },
      search: { tab: "notes", ...(next ? { agent: next } : {}) },
    });
  };
  const open = (path: string | undefined) => {
    void navigate({
      to: "/w/$workspaceId/library",
      params: { workspaceId },
      search: {
        tab: "notes",
        ...(agentId ? { agent: agentId } : {}),
        ...(path ? { note: path } : {}),
      },
    });
  };
  return { pick, open };
}

/** The Notes tab: one's notes, or those a personal agent keeps. */
export function NotesTab({
  workspaceId,
  note,
  agent,
}: {
  workspaceId: string;
  note: string | undefined;
  agent?: string | undefined;
}) {
  const { t } = useTranslation("rooms");
  const own = useSpace()?.id === workspaceId;
  const sidebar = useSidebar(workspaceId);
  const members = sidebar.data?.members ?? [];
  const agents = own ? personalAgents(members) : [];
  const current = agents.find((member) => member.agentId === agent);
  const activeAgentId =
    current?.agentId ?? (own && sidebar.isPending ? agent : undefined);
  const scope: LibraryScope = activeAgentId
    ? { kind: "agent", id: activeAgentId }
    : workspaceId;
  const { pick, open } = useOpenNote(workspaceId, activeAgentId);
  const browser = (
    <MentionsProvider value={{ members, workspaceId }}>
      <NotesBrowser
        key={
          activeAgentId ? `agent:${activeAgentId}` : `workspace:${workspaceId}`
        }
        scope={scope}
        note={note}
        onOpen={open}
      />
    </MentionsProvider>
  );
  if (!own || note !== undefined) return browser;
  return (
    <>
      <OwnerChips
        label={t("notes.scopes")}
        own={t("notes.ownSpace")}
        agents={agents.map((member) => ({ id: member.agentId, member }))}
        current={activeAgentId}
        onPick={pick}
      />
      {browser}
    </>
  );
}
