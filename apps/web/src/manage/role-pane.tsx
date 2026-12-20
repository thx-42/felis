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
import { SetCard } from "../settings/kit.tsx";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { columnsClass } from "./frame.tsx";
import { icons } from "./icons.ts";
import { RoleBadge } from "./parts.tsx";
import type { People, useChangeRoles } from "./queries.ts";
import { RoleColors, RoleName } from "./role-fields.tsx";
import { RoleForThem } from "./role-for-them.tsx";
import { stepFor } from "./role-list.tsx";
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
    <SetCard className="min-h-0 flex-row flex-wrap items-center gap-3.5 p-4">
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
    </SetCard>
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
export function RolePane({
  people,
  role,
  change,
}: {
  people: People;
  role: Role;
  change: Change;
}) {
  const { t } = useTranslation("manage");
  const [deleting, setDeleting] = useState(false);
  const mine = editsRole(people.book, people.self, role);
  const disabled = !mine || role.locked;
  const roleId = role.id;
  const set = (input: UpdateRole) =>
    change.mutate({ kind: "update", roleId, role: input });
  const parts = { people, role, disabled, onChange: set };
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <SetCard
        tint="var(--group)"
        className={cn("min-h-0 gap-3", `org-${role.color}`)}
      >
        <div className="relative flex flex-wrap items-center gap-3">
          <RoleBadge role={role} />
          <span className="flex min-w-0 flex-1 flex-col">
            <h2 className="truncate text-[17px] font-semibold">{role.name}</h2>
            <span className="t3 text-[13px]">
              {t("roles.count", { count: role.memberIds.length })}
            </span>
          </span>
          {mine ? (
            <span className="flex flex-wrap items-center gap-1">
              <RoleActions
                people={people}
                role={role}
                change={change}
                onDelete={() => setDeleting(true)}
              />
            </span>
          ) : null}
        </div>
      </SetCard>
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
        <div className="flex min-w-0 flex-col gap-5">
          <SetCard className="min-h-0 gap-4 p-4">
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
          </SetCard>
          <RoleRights {...parts} />
          {role.team ? null : <RoleForThem {...parts} />}
          <RoleTeam {...parts} />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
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
    </div>
  );
}
