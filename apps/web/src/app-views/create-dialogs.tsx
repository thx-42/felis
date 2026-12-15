import type { Sidebar } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AgentSelect } from "../picker/agent-select.tsx";
import {
  type Access,
  AccessFields,
  agentsWithin,
  memberIdsOf,
} from "./access-fields.tsx";
import { FormDialog, fieldGrid, fullRow, NameField } from "./form-dialog.tsx";
import { createCategory, createRoom, useSidebarMutation } from "./room-api.ts";
import { RoomPicker, SelectField } from "./room-fields.tsx";

type Props = { workspaceId: string; sidebar: Sidebar; onClose: () => void };

function useOpenThread({ workspaceId, onClose }: Props) {
  const navigate = useNavigate();
  return (threadId: string) => {
    onClose();
    return navigate({
      to: "/w/$workspaceId/t/$threadId",
      params: { workspaceId, threadId },
    });
  };
}

export function NewRoomDialog(props: Props & { categoryId: string | null }) {
  const { t } = useTranslation("rooms");
  const { members } = props.sidebar;
  // A new private room starts with every agent ticked.
  const [access, setAccess] = useState<Access>({
    restricted: false,
    ids: members.map((member) => member.id),
  });
  const agents = agentsWithin(members, access);
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState(props.categoryId ?? "");
  const [chosen, setAgent] = useState("");
  const agent = agents.some((m) => m.id === chosen)
    ? chosen
    : (agents[0]?.id ?? "");
  const open = useOpenThread(props);
  const mutation = useSidebarMutation(
    props.workspaceId,
    (room: { threadId: string }) => open(room.threadId),
  );
  const create = () =>
    createRoom(props.workspaceId, {
      name,
      categoryId: categoryId === "" ? null : categoryId,
      principalAgentMemberId: agent,
      memberIds: memberIdsOf(members, access),
    });
  return (
    <FormDialog
      title={t("newRoom.title")}
      submitLabel={t("newRoom.submit")}
      canSubmit={name.trim() !== "" && agent !== ""}
      state={mutation}
      onClose={props.onClose}
      onSubmit={() => mutation.mutate(create)}
    >
      <div className={fieldGrid}>
        <div className={fullRow}>
          <NameField
            label={t("newRoom.name")}
            value={name}
            onChange={setName}
          />
        </div>
        <AgentSelect
          label={t("newRoom.agent")}
          value={agent}
          onChange={setAgent}
          options={agents}
          placeholder={t("newRoom.agent")}
        />
        <SelectField
          label={t("newRoom.category")}
          value={categoryId}
          onChange={setCategoryId}
          options={[
            { value: "", label: t("newRoom.noCategory") },
            ...props.sidebar.categories.map((c) => ({
              value: c.id,
              label: c.name,
            })),
          ]}
        />
        <div className={fullRow}>
          <AccessFields
            members={members}
            access={access}
            onChange={setAccess}
          />
        </div>
      </div>
    </FormDialog>
  );
}

export function NewCategoryDialog(props: Props) {
  const { t } = useTranslation("rooms");
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<readonly string[]>([]);
  const mutation = useSidebarMutation(props.workspaceId, props.onClose);
  const loose = props.sidebar.rooms.filter(
    (room) => room.categoryId === null && room.mayManage,
  );
  const create = () =>
    createCategory(props.workspaceId, { name, roomIds: [...picked] });
  return (
    <FormDialog
      title={t("newCategory.title")}
      submitLabel={t("newCategory.submit")}
      canSubmit={name.trim() !== ""}
      state={mutation}
      onClose={props.onClose}
      onSubmit={() => mutation.mutate(create)}
    >
      <NameField
        label={t("newCategory.name")}
        value={name}
        onChange={setName}
      />
      {loose.length === 0 ? null : (
        <RoomPicker rooms={loose} picked={picked} onPick={setPicked} />
      )}
    </FormDialog>
  );
}
