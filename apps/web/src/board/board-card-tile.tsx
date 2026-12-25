import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type {
  BoardCard,
  CardAssignee,
  OrgGroup,
  SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import "../org/org-tree.css";
import { formatDueDate, isOverdue } from "./card-due.tsx";

export const keyOf = (assignee: CardAssignee) =>
  assignee.kind === "member"
    ? `member:${assignee.memberId}`
    : `group:${assignee.groupId}`;

type People = {
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
  timezone?: string | undefined;
};

/** A face, or a team's name after its colour. */
function Assignee({
  assignee,
  members,
  groups,
}: People & { assignee: CardAssignee }) {
  if (assignee.kind === "member") {
    const member = members.find((entry) => entry.id === assignee.memberId);
    return member ? (
      <span title={member.displayName} className="inline-flex">
        <MemberAvatar member={member} size={26} />
        <span className="sr-only">{member.displayName}</span>
      </span>
    ) : null;
  }
  const group = groups.find((entry) => entry.id === assignee.groupId);
  return group ? (
    <span
      className={`org-${group.color} inline-flex min-w-0 items-center gap-[5px]`}
    >
      <span aria-hidden className="org-dot size-2.5 flex-none rounded-full" />
      <span className="truncate">{group.name}</span>
    </span>
  ) : null;
}

function CardBody({
  card,
  members,
  groups,
  timezone,
}: People & { card: BoardCard }) {
  const { t, i18n } = useTranslation("rooms");
  const { checklist, comments, assignees, dueDate } = card;
  const bare =
    checklist.total === 0 && comments === 0 && !assignees.length && !dueDate;
  const overdue = dueDate ? isOverdue(dueDate, timezone) : false;
  return (
    <>
      <b className="font-semibold [overflow-wrap:anywhere]">{card.title}</b>
      {bare ? null : (
        <span className="m-flx">
          {checklist.total > 0 ? (
            <span
              title={t("board.card.checklist", checklist)}
              className="inline-flex items-center gap-2"
            >
              <Icon name="list" />
              {checklist.done}/{checklist.total}
            </span>
          ) : null}
          {comments > 0 ? (
            <span
              title={t("board.card.commentCount", { count: comments })}
              className="inline-flex items-center gap-[5px]"
            >
              <Icon name="msg" />
              {comments}
            </span>
          ) : null}
          {dueDate ? (
            <span
              title={overdue ? t("board.card.due.overdue") : undefined}
              className={cn(
                "inline-flex items-center gap-[5px]",
                overdue && "text-danger",
              )}
            >
              <Icon name="cal" />
              {formatDueDate(dueDate, i18n.language)}
            </span>
          ) : null}
          <span className="m-gr" />
          {assignees.map((assignee) => (
            <Assignee
              key={keyOf(assignee)}
              {...{ assignee, members, groups }}
            />
          ))}
        </span>
      )}
    </>
  );
}

/** A card in its column: draggable, clickable to open it (D-132). */
export function BoardCardTile({
  card,
  members,
  groups,
  timezone,
  onOpen,
}: People & {
  card: BoardCard;
  onOpen: (cardId: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const sortable = useSortable({ id: card.id });
  return (
    <button
      ref={sortable.setNodeRef}
      type="button"
      style={{
        transform: CSS.Transform.toString(sortable.transform),
        transition: sortable.transition,
      }}
      {...sortable.attributes}
      {...sortable.listeners}
      onClick={() => onOpen(card.id)}
      aria-label={t("board.card.open", { title: card.title })}
      className={cn(
        "m-pan m-tdc touch-manipulation",
        sortable.isDragging && "opacity-50",
      )}
    >
      <CardBody {...{ card, members, groups, timezone }} />
    </button>
  );
}

/** The card shown under the pointer while it is dragged. */
export function CardGhost(props: People & { card: BoardCard }) {
  return (
    <div className="m-bd contents!">
      <div className="m-pan m-tdc rotate-2 shadow-pop">
        <CardBody {...props} />
      </div>
    </div>
  );
}
