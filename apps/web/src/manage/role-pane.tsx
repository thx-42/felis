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
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import type { People, useChangeRoles } from "./queries.ts";
import { RoleColors, RoleName } from "./role-fields.tsx";
import { RoleMembers, RoleReach } from "./role-members.tsx";
import { ChiefPhrase, RoleForThem } from "./role-phrase.tsx";
import { stepFor } from "./role-stairs.tsx";
import { RoleRights, RoleTeam } from "./role-team.tsx";

type Change = ReturnType<typeof useChangeRoles>;

/** Why the role cannot be changed: a lock, or one's own rank. */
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
    <div className="m-pan">
      <div className="m-flx">
        <Icon name="lock" />
        <span className="m-gr">
          <h3>{t(role.locked ? "lock.title" : "held.title")}</h3>
          <p>
            {role.locked
              ? t(chief ? "lock.textChief" : "lock.text", { name: chief })
              : t(hasRight(book, self, "roles") ? "held.rank" : "held.right")}
          </p>
        </span>
        {onUnlock ? (
          <button type="button" className="m-bt m-sm" onClick={onUnlock}>
            {t("lock.open")}
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Its rank, its lock and its end, beside its colours. */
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
  const steps = [
    [-1, "left", t("roles.up")],
    [1, "go", t("roles.down")],
  ] as const;
  return (
    <>
      {steps.map(([by, icon, label]) => {
        const beforeId = stepFor(people, role, by);
        return (
          <button
            key={by}
            type="button"
            className="m-ig"
            aria-label={label}
            title={label}
            disabled={beforeId === undefined}
            onClick={() => {
              if (beforeId === undefined) return;
              change.mutate({ kind: "move", roleId, beforeId });
            }}
          >
            <Icon name={icon} />
          </button>
        );
      })}
      {role.team && !role.locked && isOwner(people.book, people.self) ? (
        <button
          type="button"
          className="m-ig"
          aria-label={t("lock.close")}
          title={t("lock.close")}
          onClick={() =>
            change.mutate({ kind: "update", roleId, role: { locked: true } })
          }
        >
          <Icon name="lock" />
        </button>
      ) : null}
      <button
        type="button"
        className="m-ig"
        aria-label={t("delete")}
        title={t("delete")}
        disabled={role.locked}
        onClick={onDelete}
      >
        <Icon name="trash" />
      </button>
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

/** One role: its name, the sentence of what it allows, then who holds it. */
export function RolePane({
  people,
  role,
  change,
}: {
  people: People;
  role: Role;
  change: Change;
}) {
  const desktop = useDesktop();
  const [deleting, setDeleting] = useState(false);
  const mine = editsRole(people.book, people.self, role);
  const disabled = !mine || role.locked;
  const roleId = role.id;
  const set = (input: UpdateRole) =>
    change.mutate({ kind: "update", roleId, role: input });
  const parts = { people, role, disabled, onChange: set };
  return (
    <div className="m-rph">
      <RoleName
        key={role.name}
        name={role.name}
        disabled={disabled}
        onRename={(name) => set({ name })}
      />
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
      {role.team && role.chiefMemberId ? (
        <ChiefPhrase {...parts} />
      ) : role.team ? null : (
        <RoleForThem {...parts} />
      )}
      <div className="m-flx m-rlf">
        <RoleColors
          value={role.color}
          disabled={disabled}
          onChange={(color) => set({ color })}
        />
        <span className="m-gr" />
        {mine ? (
          <RoleActions
            people={people}
            role={role}
            change={change}
            onDelete={() => setDeleting(true)}
          />
        ) : null}
      </div>
      {change.error ? (
        <p role="alert" className="m-formerr">
          {errorText(change.error)}
        </p>
      ) : null}
      <div className={cn(desktop && "m-cols")}>
        <div>
          <RoleMembers
            people={people}
            role={role}
            disabled={disabled || change.isPending}
            onGive={(memberId, on) =>
              change.mutate({ kind: on ? "give" : "take", roleId, memberId })
            }
          />
        </div>
        <div>
          <RoleRights {...parts} />
          <RoleTeam {...parts} />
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
