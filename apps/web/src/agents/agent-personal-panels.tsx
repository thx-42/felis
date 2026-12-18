import type { AgentDetail } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { NotesBrowser } from "../library/notes-browser.tsx";
import { MemoryList } from "../memory/memory-list.tsx";

const frame =
  "flex h-[70vh] min-h-[480px] max-h-[720px] flex-1 flex-col overflow-hidden rounded-md border border-line bg-bg";

/** A personal agent's own portable memory, outside any workspace's. */
export function PersonalMemoryPanel({ detail }: { detail: AgentDetail }) {
  const { t } = useTranslation("rooms");
  const members = useSidebar(detail.workspaceId).data?.members ?? [];
  return (
    <div className={frame}>
      <MemoryList
        workspaceId={detail.workspaceId}
        agentId={detail.id}
        owner={null}
        members={members}
        title={t("memory.of", { name: detail.file.header.name })}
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
    <div className={frame}>
      <NotesBrowser
        key={`agent:${agentId}`}
        scope={{ kind: "agent", id: agentId }}
        note={note}
        onOpen={open}
      />
    </div>
  );
}
