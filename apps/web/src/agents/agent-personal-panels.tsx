import type { AgentDetail } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useSidebar } from "../app-views/queries.ts";
import { NotesBrowser } from "../library/notes-browser.tsx";
import { MemoryList } from "../memory/memory-list.tsx";

/** A personal agent's own portable memory, outside any workspace's. */
export function PersonalMemoryPanel({ detail }: { detail: AgentDetail }) {
  const members = useSidebar(detail.workspaceId).data?.members ?? [];
  return (
    <div className="min-w-0 flex-1">
      <MemoryList
        workspaceId={detail.workspaceId}
        agentId={detail.id}
        owner={null}
        members={members}
      />
    </div>
  );
}

/** A personal agent's own notes library, outside any workspace's. */
export function PersonalLibraryPanel({
  agentId,
  note,
}: {
  agentId: string;
  note: string | undefined;
}) {
  const navigate = useNavigate();
  const open = (path: string | undefined) => {
    void navigate({
      to: "/agents/$agentId",
      params: { agentId },
      search: { tab: "library", ...(path ? { note: path } : {}) },
    });
  };
  return (
    <div className="min-w-0 flex-1">
      <NotesBrowser
        key={`agent:${agentId}`}
        scope={{ kind: "agent", id: agentId }}
        note={note}
        onOpen={open}
      />
    </div>
  );
}
