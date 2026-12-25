import {
  type GroupColor,
  groupColors,
  type Org,
  type SidebarMember,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog, NameField } from "../app-views/form-dialog.tsx";
import { Crew } from "./crew.tsx";
import { useChangeOrg } from "./org-queries.ts";

/** A new group: its name and its agents, the first chosen as its chief. */
export function NewGroup({
  workspaceId,
  org,
  agents,
  onClose,
}: {
  workspaceId: string;
  org: Org;
  agents: readonly SidebarMember[];
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const change = useChangeOrg(workspaceId);
  const [name, setName] = useState("");
  const [ids, setIds] = useState<readonly string[]>([]);
  const color: GroupColor =
    groupColors[org.groups.length % groupColors.length] ?? "blue";
  const crew = ids.flatMap((id) => agents.find((one) => one.id === id) ?? []);
  return (
    <FormDialog
      single
      title={t("org.newGroup")}
      submitLabel={t("team.create")}
      canSubmit={name.trim() !== "" && crew.length > 0}
      state={change}
      onSubmit={() =>
        change.mutate(
          {
            kind: "create",
            body: { name: name.trim(), color, memberIds: [...ids] },
          },
          { onSuccess: onClose },
        )
      }
      onClose={onClose}
    >
      <NameField label={t("team.groupName")} value={name} onChange={setName} />
      <Crew
        mayEmpty
        crew={crew}
        others={agents.filter((one) => !ids.includes(one.id))}
        onChief={(id) => setIds([id, ...ids.filter((one) => one !== id)])}
        onAdd={(id) => setIds([...ids, id])}
        onRemove={(id, next) => {
          const rest = ids.filter((one) => one !== id);
          setIds(next ? [next, ...rest.filter((one) => one !== next)] : rest);
        }}
      />
    </FormDialog>
  );
}
