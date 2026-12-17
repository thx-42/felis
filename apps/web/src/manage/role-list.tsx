import {
  editsRole,
  hasRight,
  type Role,
  rankOf,
  roleRank,
} from "@felis/shared";
import { type DragEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { PlusIcon } from "../ui/plus-icon.tsx";
import { BackButton } from "./frame.tsx";
import { icons } from "./icons.ts";
import { IconBadge, LineText, RoleBadge } from "./parts.tsx";
import type { People } from "./queries.ts";

/** A type of its own, so a dragged file or room never lands in the list. */
const dragType = "application/x-felis-role";

export type Move = (roleId: string, beforeId: string | null) => void;

/** Above or below the role under the pointer, and the role it then precedes. */
function useRoleDrop(roles: readonly Role[], move: Move) {
  const [spot, setSpot] = useState<{ id: string; below: boolean }>();
  const props = (role: Role, movable: boolean) => ({
    onDragStart: (event: DragEvent) => {
      if (!movable) {
        event.preventDefault();
        return;
      }
      event.dataTransfer.setData(dragType, role.id);
      event.dataTransfer.effectAllowed = "move";
    },
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes(dragType)) return;
      event.preventDefault();
      const box = event.currentTarget.getBoundingClientRect();
      const below = event.clientY > box.top + box.height / 2;
      setSpot({ id: role.id, below });
    },
    onDragLeave: (event: DragEvent) => {
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
        return;
      }
      setSpot(undefined);
    },
    onDrop: (event: DragEvent) => {
      const dragged = event.dataTransfer.getData(dragType);
      const rest = roles.filter((one) => one.id !== dragged);
      const at = rest.findIndex((one) => one.id === role.id);
      const below = spot?.below ?? false;
      setSpot(undefined);
      if (!dragged || at === -1) return;
      event.preventDefault();
      move(dragged, rest[below ? at + 1 : at]?.id ?? null);
    },
  });
  return { spot, props };
}

function useRoleLine(people: People) {
  const { t } = useTranslation("manage");
  return (role: Role) => {
    const count = t("roles.count", { count: role.memberIds.length });
    return role.team && role.chiefMemberId
      ? `${count}, ${t("roles.led", { name: people.nameOf(role.chiefMemberId) })}`
      : count;
  };
}

function Fixed(props: { face: React.ReactNode; name: string; hint: string }) {
  return (
    <div className="flex min-h-12 items-center gap-3 px-2.5 py-1.5">
      <span className="w-3.5 flex-none" />
      {props.face}
      <LineText name={props.name} hint={props.hint} />
    </div>
  );
}

/** Every role, the highest first; dragging one changes its rank. */
export function RoleList({
  people,
  chosen,
  onChoose,
  onNew,
  onMove,
  onBack,
}: {
  people: People;
  chosen: string | undefined;
  onChoose: (roleId: string) => void;
  onNew: () => void;
  onMove: Move;
  onBack: () => void;
}) {
  const { t } = useTranslation("manage");
  const { book, self, members } = people;
  const line = useRoleLine(people);
  const drop = useRoleDrop(book.roles, onMove);
  const owner = members.find((member) =>
    book.members.some((one) => one.owner && one.id === member.id),
  );
  return (
    <div className="flex h-full flex-col gap-0.5 overflow-y-auto p-3 md:pt-6">
      <div className="flex min-h-9 items-center gap-2 px-2.5">
        <BackButton onBack={onBack} />
        <h1 className="mr-auto text-xl font-semibold tracking-[-0.01em]">
          {t("sections.roles")}
        </h1>
        {hasRight(book, self, "roles") ? (
          <Button size="sm" data-glow="roles" onClick={onNew}>
            <PlusIcon />
            {t("roles.new")}
          </Button>
        ) : null}
      </div>
      <p className="px-2.5 py-2 text-[13px] text-ink-3">{t("roles.help")}</p>
      <Fixed
        face={<MemberAvatar member={owner} size={32} />}
        name={t("roles.owner")}
        hint={t("roles.ownerHint", { name: owner?.displayName ?? "" })}
      />
      {book.roles.map((role) => {
        const movable = editsRole(book, self, role) && !role.locked;
        const here = drop.spot?.id === role.id;
        return (
          <button
            key={role.id}
            type="button"
            draggable={movable}
            aria-current={role.id === chosen ? "true" : undefined}
            onClick={() => onChoose(role.id)}
            {...drop.props(role, movable)}
            className={cn(
              "flex min-h-12 w-full items-center gap-3 rounded-[10px] px-2.5 py-1.5 hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:aria-[current=true]:bg-hover",
              movable && "cursor-grab",
              here &&
                (drop.spot?.below
                  ? "shadow-[0_2px_0_var(--accent)]"
                  : "shadow-[0_-2px_0_var(--accent)]"),
            )}
          >
            <span className="w-3.5 flex-none text-ink-3">
              {movable ? (
                <LineIcon
                  d={icons.grip}
                  className="size-3.5 [stroke-width:2.6]"
                />
              ) : null}
            </span>
            <RoleBadge role={role} />
            <LineText name={role.name} hint={line(role)} />
            {role.locked ? (
              <span
                role="img"
                title={t("lock.title")}
                aria-label={t("lock.title")}
              >
                <LineIcon d={icons.lock} className="size-4 text-ink-2" />
              </span>
            ) : null}
          </button>
        );
      })}
      <Fixed
        face={<IconBadge icon="everyone" />}
        name={t("roles.everyone")}
        hint={t("roles.everyoneHint")}
      />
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
