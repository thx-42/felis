import {
  editsRole,
  hasRight,
  isOwner,
  type Role,
  type UpdateRole,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { columnsClass, SettingsPane } from "./frame.tsx";
import { icons } from "./icons.ts";
import { NewRoleDialog } from "./new-role.tsx";
import { RoleBadge } from "./parts.tsx";
import { type People, useChangeRoles } from "./queries.ts";
import { RoleColors, RoleName } from "./role-fields.tsx";
import { RoleList, stepFor } from "./role-list.tsx";
import { RoleMembers, RoleReach } from "./role-members.tsx";
import { RoleRights, RoleTeam } from "./role-team.tsx";

type Change = ReturnType<typeof useChangeRoles>;

/** Why the page cannot be changed: a lock, or one's own rank. */
function Held({
  people,
  role,
  onUnlock,
}: {
  people: People;
  role: Role;
  onUnlock: (() => void) | undefined;
}) {
  const { t } = useTranslation("manage");
  const { book, self } = people;
  const chief = role.chiefMemberId ? people.nameOf(role.chiefMemberId) : "";
  return (
    <div className="flex flex-wrap items-center gap-3.5 rounded-lg border border-line-2 bg-raised px-4 py-3.5">
      <LineIcon d={icons.lock} className="size-4 flex-none" />
      <div className="min-w-0 flex-1 basis-60">
        <strong className="block text-sm font-semibold">
          {t(role.locked ? "lock.title" : "held.title")}
        </strong>
        <span className="text-[13px] text-ink-2">
          {role.locked
            ? t(chief ? "lock.textChief" : "lock.text", { name: chief })
            : t(hasRight(book, self, "roles") ? "held.rank" : "held.right")}
        </span>
      </div>
      {onUnlock ? (
        <Button size="sm" variant="secondary" onClick={onUnlock}>
          {t("lock.open")}
        </Button>
      ) : null}
    </div>
  );
}

function RoleActions({
  people,
  role,
  change,
  onDelete,
}: {
  people: People;
  role: Role;
  change: Change;
  onDelete: () => void;
}) {
  const { t } = useTranslation("manage");
  const roleId = role.id;
  const lockLabel = t(role.locked ? "lock.open" : "lock.close");
  return (
    <>
      {role.team && isOwner(people.book, people.self) ? (
        <button
          type="button"
          aria-pressed={role.locked}
          aria-label={lockLabel}
          title={lockLabel}
          className="icon-btn aria-pressed:bg-accent-soft aria-pressed:text-accent"
          onClick={() =>
            change.mutate({
              kind: "update",
              roleId,
              role: { locked: !role.locked },
            })
          }
        >
          <LineIcon d={role.locked ? icons.lock : icons.unlock} />
        </button>
      ) : null}
      {([-1, 1] as const).map((by) => {
        const beforeId = stepFor(people, role, by);
        const label = t(by === -1 ? "roles.up" : "roles.down");
        return (
          <button
            key={by}
            type="button"
            aria-label={label}
            title={label}
            disabled={beforeId === undefined}
            className="icon-btn disabled:opacity-30"
            onClick={() => {
              if (beforeId === undefined) return;
              change.mutate({ kind: "move", roleId, beforeId });
            }}
          >
            <LineIcon d={by === -1 ? icons.up : icons.down} />
          </button>
        );
      })}
      <Button
        size="sm"
        variant="danger"
        disabled={role.locked}
        onClick={onDelete}
      >
        {t("delete")}
      </Button>
    </>
  );
}

function DeleteRole({
  role,
  change,
  onClose,
}: {
  role: Role;
  change: Change;
  onClose: () => void;
}) {
  const { t } = useTranslation("manage");
  return (
    <FormDialog
      title={t("deleteRole.title", { name: role.name })}
      submitLabel={t("delete")}
      danger
      state={change}
      onClose={onClose}
      onSubmit={() =>
        change.mutate(
          { kind: "delete", roleId: role.id },
          { onSuccess: onClose },
        )
      }
    >
      <p className="text-sm text-ink-2">{t("deleteRole.warning")}</p>
    </FormDialog>
  );
}

/** One role: what it is called, what it allows, who holds it. */
function RolePane({
  people,
  role,
  change,
  onBack,
}: {
  people: People;
  role: Role;
  change: Change;
  onBack: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const mine = editsRole(people.book, people.self, role);
  const disabled = !mine || role.locked;
  const roleId = role.id;
  const set = (input: UpdateRole) =>
    change.mutate({ kind: "update", roleId, role: input });
  const parts = { people, role, disabled, onChange: set };
  return (
    <SettingsPane
      title={role.name}
      onBack={onBack}
      badge={<RoleBadge role={role} />}
      actions={
        mine ? (
          <RoleActions
            people={people}
            role={role}
            change={change}
            onDelete={() => setDeleting(true)}
          />
        ) : null
      }
    >
      {disabled ? (
        <Held
          people={people}
          role={role}
          onUnlock={
            role.locked && isOwner(people.book, people.self)
              ? () => set({ locked: false })
              : undefined
          }
        />
      ) : null}
      {change.error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(change.error)}
        </p>
      ) : null}
      <div className={cn(columnsClass, disabled && "opacity-60")}>
        <div className="flex flex-col gap-5">
          <RoleName
            key={role.name}
            name={role.name}
            disabled={disabled}
            onRename={(name) => set({ name })}
          />
          <RoleColors
            value={role.color}
            disabled={disabled}
            onChange={(color) => set({ color })}
          />
          <RoleRights {...parts} />
          <RoleTeam {...parts} />
        </div>
        <div className="flex flex-col gap-5">
          <RoleMembers
            people={people}
            role={role}
            disabled={disabled || change.isPending}
            onGive={(memberId, on) =>
              change.mutate({ kind: on ? "give" : "take", roleId, memberId })
            }
          />
          <RoleReach people={people} role={role} />
        </div>
      </div>
      {deleting ? (
        <DeleteRole
          role={role}
          change={change}
          onClose={() => setDeleting(false)}
        />
      ) : null}
    </SettingsPane>
  );
}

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
  return (
    <div className="flex min-h-0 flex-1">
      <div
        className={cn(
          "w-full flex-none border-line md:w-[300px] md:border-r",
          found && "max-md:hidden",
        )}
      >
        <RoleList
          people={people}
          chosen={role?.id}
          onChoose={onChoose}
          onNew={() => setCreating(true)}
          onMove={(id, beforeId) =>
            change.mutate({ kind: "move", roleId: id, beforeId })
          }
          onBack={onBack}
        />
      </div>
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col overflow-y-auto",
          !found && "max-md:hidden",
        )}
      >
        {role ? (
          <RolePane
            key={role.id}
            people={people}
            role={role}
            change={change}
            onBack={() => onChoose(undefined)}
          />
        ) : (
          <p className="m-auto p-6 text-center text-sm text-ink-3">
            {t("roles.empty")}
          </p>
        )}
      </div>
      {creating ? (
        <NewRoleDialog
          workspaceId={workspaceId}
          onCreated={onChoose}
          onClose={() => setCreating(false)}
        />
      ) : null}
    </div>
  );
}
