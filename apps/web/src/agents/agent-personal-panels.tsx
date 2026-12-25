import { type AgentDetail, memoryRoomSchema } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { Box } from "../kit/bits.tsx";
import { Row } from "../kit/row.tsx";
import { NotesBrowser } from "../library/notes-browser.tsx";
import { MemoryList } from "../memory/memory-list.tsx";
import { Select } from "../ui/select.tsx";
import type { AgentForm } from "./form.ts";

/**
 * What an agent remembers, and the room it is given. A personal agent's memory
 * travels with it; any other's belongs to the space.
 */
export function MemoryPanel({
  detail,
  form,
  update,
}: {
  detail: AgentDetail;
  form: AgentForm;
  update: (patch: Partial<AgentForm>) => void;
}) {
  const { t } = useTranslation("agents");
  const members = useSidebar(detail.workspaceId).data?.members;
  const seat = members?.find((one) => one.agentId === detail.id)?.id;
  if (members === undefined || seat === undefined) return null;
  return (
    <div className="min-w-0 flex-1">
      <MemoryList
        workspaceId={detail.workspaceId}
        agentId={detail.personal ? detail.id : undefined}
        owner={detail.personal ? null : seat}
        members={members}
      />
      <Box>
        <Row
          title={t("memoryRoom.label")}
          text={t("memoryRoom.hint")}
          aside={
            <Select
              className="m-stsel"
              label={t("memoryRoom.label")}
              value={form.memoryRoom}
              options={memoryRoomSchema.options.map((id) => ({
                id,
                label: t(`memoryRoom.${id}`),
              }))}
              onChange={(id) =>
                update({ memoryRoom: memoryRoomSchema.parse(id) })
              }
            />
          }
        />
      </Box>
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
