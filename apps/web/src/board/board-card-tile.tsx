import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type {
  Board,
  BoardCard,
  CardAssignee,
  OrgGroup,
  SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { GoalStateLabel, TurnsBar } from "../goals/goal-bits.tsx";
import { cn } from "../lib/cn.ts";
import "../org/org-tree.css";
import { Button } from "../ui/button.tsx";

const commentIcon = (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A1.5 1.5 0 0 1 4 14.5z" />
  </svg>
);

const keyOf = (assignee: CardAssignee) =>
  assignee.kind === "member"
    ? `member:${assignee.memberId}`
    : `group:${assignee.groupId}`;

function Assignee({
  assignee,
  members,
  groups,
}: {
  assignee: CardAssignee;
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
}) {
  if (assignee.kind === "member") {
    const member = members.find((entry) => entry.id === assignee.memberId);
    return member ? (
      <span
        title={member.displayName}
        className="-ml-1.5 inline-flex rounded-xs shadow-[0_0_0_2px_var(--surface)] first:ml-0"
      >
        <MemberAvatar member={member} size={22} />
        <span className="sr-only">{member.displayName}</span>
      </span>
    ) : null;
  }
  const group = groups.find((entry) => entry.id === assignee.groupId);
  return group ? (
    <span className={`org-${group.color} chip ml-1.5 first:ml-0`}>
      <span aria-hidden className="org-dot h-2.5 w-2.5 rounded-full" />
      {group.name}
    </span>
  ) : null;
}

function CardBody({
  card,
  members,
  groups,
}: {
  card: BoardCard;
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
}) {
  const { t } = useTranslation("rooms");
  const checklist = card.checklist;
  const percent =
    checklist.total > 0 ? (checklist.done / checklist.total) * 100 : 0;
  return (
    <>
      <span className="w-full min-w-0 text-sm font-medium leading-[1.35] [overflow-wrap:anywhere]">
        {card.title}
      </span>
      {checklist.total > 0 ? (
        <span
          title={t("board.card.checklist", {
            done: checklist.done,
            total: checklist.total,
          })}
          className="flex w-full items-center gap-2"
        >
          <span className="bar h-1 flex-1">
            <i style={{ width: `${percent}%` }} />
          </span>
          <span className="t3 num text-xs">
            {checklist.done}/{checklist.total}
          </span>
        </span>
      ) : null}
      {card.goal === null ? null : (
        <span className="flex w-full items-center gap-2">
          <GoalStateLabel goal={card.goal} className="text-xs" />
          <TurnsBar used={card.goal.turnsUsed} max={card.goal.maxTurns} />
          <span className="t3 num text-xs">
            {card.goal.turnsUsed}/{card.goal.maxTurns}
          </span>
        </span>
      )}
      <span className="flex min-h-[22px] w-full items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center">
          {card.assignees.map((assignee) => (
            <Assignee
              key={keyOf(assignee)}
              assignee={assignee}
              members={members}
              groups={groups}
            />
          ))}
        </span>
        {card.comments > 0 ? (
          <span
            title={t("board.card.commentCount", { count: card.comments })}
            className="t3 num inline-flex items-center gap-1 text-xs"
          >
            {commentIcon}
            {card.comments}
          </span>
        ) : null}
      </span>
    </>
  );
}

/** A card in its column: draggable, clickable to open it (D-132). */
export function BoardCardTile({
  card,
  members,
  groups,
  onOpen,
}: {
  card: BoardCard;
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
  onOpen: (cardId: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const sortable = useSortable({ id: card.id });
  return (
    <div
      ref={sortable.setNodeRef}
      style={{
        transform: CSS.Transform.toString(sortable.transform),
        transition: sortable.transition,
      }}
    >
      <button
        type="button"
        {...sortable.attributes}
        {...sortable.listeners}
        onClick={() => onOpen(card.id)}
        aria-label={t("board.card.open", { title: card.title })}
        className={cn(
          "card flex w-full cursor-grab touch-none flex-col items-start gap-2.5 rounded-md px-3.5 py-3 text-left hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:cursor-grabbing",
          sortable.isDragging && "opacity-50",
        )}
      >
        <CardBody card={card} members={members} groups={groups} />
      </button>
    </div>
  );
}

/** The card shown under the pointer while it is dragged. */
export function CardGhost({
  card,
  members,
  groups,
}: {
  card: BoardCard;
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
}) {
  return (
    <div className="card pop flex w-64 flex-col items-start gap-2.5 rounded-md px-3.5 py-3">
      <CardBody card={card} members={members} groups={groups} />
    </div>
  );
}

/** The archived cards, read-only, each one restorable. */
export function ArchivedCards({
  board,
  busy,
  onRestore,
}: {
  board: Board;
  busy: boolean;
  onRestore: (cardId: string) => void;
}) {
  const { t } = useTranslation("rooms");
  if (board.cards.length === 0) {
    return <p className="t3 p-7 text-[13px]">{t("board.archivedEmpty")}</p>;
  }
  return (
    <ul className="grid list-none gap-2 px-7 py-6 sm:grid-cols-2 xl:grid-cols-3">
      {board.cards.map((card) => {
        const column = board.columns.find(
          (entry) => entry.id === card.columnId,
        );
        return (
          <li
            key={card.id}
            className="card flex flex-col gap-2.5 rounded-md px-3.5 py-3"
          >
            <div className="flex items-start justify-between gap-2">
              <h2 className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">
                {card.title}
              </h2>
              {column ? (
                <small className="t3 text-xs">{column.name}</small>
              ) : null}
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="self-start"
              disabled={busy}
              onClick={() => onRestore(card.id)}
            >
              {t("board.restore")}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
