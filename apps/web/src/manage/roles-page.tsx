import { hasRight } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { EmptyState } from "../settings/kit.tsx";
import { Button } from "../ui/button.tsx";
import { PlusIcon } from "../ui/plus-icon.tsx";
import { SettingsPane } from "./frame.tsx";
import { icons } from "./icons.ts";
import { NewRoleDialog } from "./new-role.tsx";
import { type People, useChangeRoles } from "./queries.ts";
import { RoleList } from "./role-list.tsx";
import { RolePane } from "./role-pane.tsx";

/** The roles on the left, the one chosen beside them. */
export function RolesPage({
  workspaceId,
  people,
  roleId,
  onChoose,
  onBack,
}: {
  workspaceId: string;
  people: People;
  /** From the address; the highest role without one. */
  roleId: string | undefined;
  onChoose: (roleId: string | undefined) => void;
  onBack: () => void;
}) {
  const { t } = useTranslation("manage");
  const change = useChangeRoles(workspaceId);
  const [creating, setCreating] = useState(false);
  const { roles } = people.book;
  const found = roles.find((one) => one.id === roleId);
  const role = found ?? roles[0];
  const canManage = hasRight(people.book, people.self, "roles");
  return (
    <SettingsPane
      title={t("sections.roles")}
      onBack={found ? () => onChoose(undefined) : onBack}
      actions={
        canManage ? (
          <Button size="sm" data-glow="roles" onClick={() => setCreating(true)}>
            <PlusIcon />
            {t("roles.new")}
          </Button>
        ) : null
      }
    >
      <div className="flex flex-col gap-4">
        <p className="t3 text-[13px]">{t("roles.help")}</p>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,300px)_minmax(0,1fr)] md:items-start">
          <div className={cn("min-w-0", found && "max-md:hidden")}>
            <RoleList
              people={people}
              chosen={role?.id}
              onChoose={onChoose}
              onMove={(id, beforeId) =>
                change.mutate({ kind: "move", roleId: id, beforeId })
              }
            />
          </div>
          <div className={cn("min-w-0", !found && "max-md:hidden")}>
            {role ? (
              <RolePane
                key={role.id}
                people={people}
                role={role}
                change={change}
              />
            ) : (
              <EmptyState
                icon={icons.roles}
                text={t("roles.empty")}
                className="m-4 self-stretch"
              />
            )}
          </div>
        </div>
      </div>
      {creating ? (
        <NewRoleDialog
          workspaceId={workspaceId}
          onCreated={onChoose}
          onClose={() => setCreating(false)}
        />
      ) : null}
    </SettingsPane>
  );
}
