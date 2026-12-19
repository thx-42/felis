import type { SidebarMember } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { MentionsProvider } from "../chat/mentions.tsx";
import { cn } from "../lib/cn.ts";
import { useSpace } from "../space/queries.ts";
import { NotesBrowser } from "./notes-browser.tsx";
import type { LibraryScope } from "./queries.ts";

function ScopeButton(props: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={props.selected}
      onClick={props.onClick}
      className={cn(
        "row min-h-11 w-full gap-2.5 text-left font-medium",
        props.selected && "on",
      )}
    >
      {props.children}
    </button>
  );
}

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

function ScopeList({
  agents,
  current,
  onPick,
}: {
  agents: readonly (SidebarMember & { agentId: string })[];
  current: string | undefined;
  onPick: (agentId: string | undefined) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <nav
      aria-label={t("notes.scopes")}
      className="flex max-h-[45vh] w-full flex-none flex-col gap-px overflow-y-auto border-b border-line bg-(--sidebar) px-3 py-4 md:max-h-none md:w-[244px] md:border-r md:border-b-0"
    >
      <ScopeButton
        selected={current === undefined}
        onClick={() => onPick(undefined)}
      >
        <span>{t("notes.ownSpace")}</span>
      </ScopeButton>
      <h3 className="eyebrow px-2.5 pt-4 pb-1.5">{t("notes.agents")}</h3>
      {agents.map((member) => (
        <ScopeButton
          key={member.agentId}
          selected={current === member.agentId}
          onClick={() => onPick(member.agentId)}
        >
          <MemberAvatar member={member} size={20} />
          {member.displayName}
        </ScopeButton>
      ))}
    </nav>
  );
}

/** The Notes tab: search, tree, rendered note, backlinks and link graph. */
export function NotesTab({
  workspaceId,
  note,
  agent,
}: {
  workspaceId: string;
  note: string | undefined;
  agent?: string | undefined;
}) {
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
  if (!own) return browser;
  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <ScopeList agents={agents} current={activeAgentId} onPick={pick} />
      {browser}
    </div>
  );
}
