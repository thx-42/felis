import {
  editsRole,
  type Role,
  rankOf,
  roleRank,
  type SidebarMember,
} from "@felis/shared";
import { type DragEvent, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import { skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { MemberFace } from "../org/agent-face.tsx";
import { groupHue } from "../org/group-hue.ts";
import type { People } from "./queries.ts";

/** A type of its own, so a dragged file or room never lands in the stairs. */
const dragType = "application/x-felis-role";

/** Before or after the step under the pointer, and the role it then precedes. */
function useRoleDrop(
  roles: readonly Role[],
  move: (roleId: string, beforeId: string | null) => void,
) {
  const [spot, setSpot] = useState<{ id: string; after: boolean }>();
  const props = (role: Role, movable: boolean) => ({
    draggable: movable,
    onDragStart: (event: DragEvent) => {
      event.dataTransfer.setData(dragType, role.id);
      event.dataTransfer.effectAllowed = "move";
    },
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes(dragType)) return;
      event.preventDefault();
      const box = event.currentTarget.getBoundingClientRect();
      const after = event.clientX > box.left + box.width / 2;
      setSpot({ id: role.id, after });
    },
    onDragLeave: () => setSpot(undefined),
    onDrop: (event: DragEvent) => {
      const dragged = event.dataTransfer.getData(dragType);
      const rest = roles.filter((one) => one.id !== dragged);
      const at = rest.findIndex((one) => one.id === role.id);
      const after = spot?.after ?? false;
      setSpot(undefined);
      if (!dragged || at === -1) return;
      event.preventDefault();
      move(dragged, rest[after ? at + 1 : at]?.id ?? null);
    },
  });
  const edge = (role: Role) =>
    spot?.id === role.id ? (spot.after ? "m-after" : "m-before") : undefined;
  return { edge, props };
}

const shown = 5;

function StepFaces({
  members,
  seen,
  onSee,
}: {
  members: readonly SidebarMember[];
  seen: string | undefined;
  onSee: (memberId: string) => void;
}) {
  const desktop = useDesktop();
  return (
    <span className="m-fcs">
      {members.slice(0, shown).map((one) => (
        <button
          key={one.id}
          type="button"
          className={cn(one.id === seen && "m-on")}
          aria-label={one.displayName}
          aria-pressed={one.id === seen}
          onClick={() => onSee(one.id)}
        >
          <MemberFace member={one} size={desktop ? 44 : 32} />
        </button>
      ))}
      {members.length > shown ? (
        <small className="m-tag">+{members.length - shown}</small>
      ) : null}
    </span>
  );
}

/** One step: who holds the role above it, and its height is its rank. */
function Step(props: {
  name: string;
  hue: number;
  height: number;
  count: number;
  on: boolean;
  locked?: boolean;
  faces: ReactNode;
  edge?: string | undefined;
  drag?: ReturnType<ReturnType<typeof useRoleDrop>["props"]>;
  onPick: () => void;
}) {
  const { t } = useTranslation("manage");
  return (
    <div
      className={cn("m-stc", props.on && "m-on", props.edge)}
      style={{ ...skin({ h: props.hue }), "--r": props.height } as object}
      {...props.drag}
    >
      {props.faces}
      <button
        type="button"
        className="m-stp2"
        aria-pressed={props.on}
        onClick={props.onPick}
      >
        <b>{props.name}</b>
        <small>
          {props.count}
          {props.locked ? (
            <span role="img" aria-label={t("lock.title")}>
              <Icon name="lock" />
            </span>
          ) : null}
        </small>
      </button>
    </div>
  );
}

/** The two steps no one moves: the owner's, and those without a role. */
export type Picked = { role: string } | { step: "owner" | "everyone" };

/** The roles as stairs, from the most to the least power; dragging one moves it. */
export function RoleStairs({
  people,
  picked,
  seen,
  onPick,
  onSee,
  onMove,
  onNew,
}: {
  people: People;
  picked: Picked | undefined;
  /** The member whose face is open. */
  seen: string | undefined;
  onPick: (picked: Picked) => void;
  onSee: (memberId: string) => void;
  onMove: (roleId: string, beforeId: string | null) => void;
  onNew: (() => void) | undefined;
}) {
  const { t } = useTranslation("manage");
  const { book, self } = people;
  const { roles } = book;
  // People first, as on the space's own pages.
  const members = people.members.toSorted(
    (left, right) =>
      Number(left.kind === "agent") - Number(right.kind === "agent"),
  );
  const drop = useRoleDrop(roles, onMove);
  const owners = members.filter((one) =>
    book.members.some((entry) => entry.owner && entry.id === one.id),
  );
  const others = members.filter(
    (one) =>
      !owners.includes(one) &&
      !roles.some((role) => role.memberIds.includes(one.id)),
  );
  const faces = (list: readonly SidebarMember[]) => (
    <StepFaces members={list} seen={seen} onSee={onSee} />
  );
  const fixed = (step: "owner" | "everyone", list: typeof owners) => (
    <Step
      name={t(`roles.${step}`)}
      hue={step === "owner" ? 275 : 250}
      height={step === "owner" ? roles.length + 2 : 1}
      count={list.length}
      on={picked !== undefined && "step" in picked && picked.step === step}
      faces={faces(list)}
      onPick={() => onPick({ step })}
    />
  );
  return (
    // biome-ignore lint/a11y/useSemanticElements: steps, not fields of a form.
    <div className="m-stairs" role="group" aria-label={t("roles.stairs")}>
      {fixed("owner", owners)}
      {roles.map((role, index) => (
        <Step
          key={role.id}
          name={role.name}
          hue={groupHue[role.color]}
          height={roles.length - index + 1}
          count={role.memberIds.length}
          locked={role.locked}
          on={
            picked !== undefined && "role" in picked && picked.role === role.id
          }
          faces={faces(
            members.filter((one) => role.memberIds.includes(one.id)),
          )}
          edge={drop.edge(role)}
          drag={drop.props(role, editsRole(book, self, role) && !role.locked)}
          onPick={() => onPick({ role: role.id })}
        />
      ))}
      {fixed("everyone", others)}
      {onNew ? (
        <button
          type="button"
          className="m-stc m-add2"
          aria-label={t("newRole.title")}
          onClick={onNew}
        >
          <span className="m-stp2">
            <Icon name="plus" />
          </span>
        </button>
      ) : null}
    </div>
  );
}

/** Where a step up or down leads; undefined when it may not be taken. */
export function stepFor(
  people: People,
  role: Role,
  by: -1 | 1,
): string | null | undefined {
  const { book, self } = people;
  const at = roleRank(book, role.id);
  const to = at + by;
  if (role.locked || !editsRole(book, self, role)) return undefined;
  if (to <= rankOf(book, self) || to >= book.roles.length) return undefined;
  return by === -1 ? book.roles[to]?.id : (book.roles[to + 1]?.id ?? null);
}
