import type {
  CardActivity as Activity,
  CardAssignee,
  OrgGroup,
  SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Streamdown } from "streamdown";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { markdownRehypePlugins } from "../chat/markdown-plugins.ts";
import { currentLocale } from "../i18n/i18n.ts";

function whenOf(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.valueOf())) return "";
  return new Intl.DateTimeFormat(currentLocale(), {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

function CommentBody({ body }: { body: string }) {
  return (
    <div className="streamdown min-w-0 text-[15px]">
      <Streamdown rehypePlugins={markdownRehypePlugins} mode="static" skipHtml>
        {body}
      </Streamdown>
    </div>
  );
}

/** What happened to a card, oldest first: comments and short grey lines. */
export function CardActivity({
  activity,
  members,
  groups,
}: {
  activity: readonly Activity[];
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
}) {
  const { t } = useTranslation("rooms");
  const someone = t("board.card.activity.someone");
  const nameOf = (memberId: string) =>
    members.find((entry) => entry.id === memberId)?.displayName ?? someone;
  const assigneeName = (target: CardAssignee) => {
    if (target.kind === "member") {
      return (
        members.find((entry) => entry.id === target.memberId)?.displayName ??
        someone
      );
    }
    return groups.find((entry) => entry.id === target.groupId)?.name ?? someone;
  };
  const lineOf = (entry: Activity): string => {
    const name = nameOf(entry.memberId);
    switch (entry.kind) {
      case "comment":
        return "";
      case "created":
        return t("board.card.activity.created", { name });
      case "moved":
        return t("board.card.activity.moved", {
          name,
          from: entry.from,
          to: entry.to,
        });
      case "assigned":
        return t("board.card.activity.assigned", {
          name,
          target: assigneeName(entry.assignee),
        });
      case "unassigned":
        return t("board.card.activity.unassigned", {
          name,
          target: assigneeName(entry.assignee),
        });
      case "archived":
        return t("board.card.activity.archived", { name });
      case "restored":
        return t("board.card.activity.restored", { name });
    }
  };
  return activity.length === 0 ? null : (
    <ol className="m-0 grid list-none gap-[13px] p-0">
      {activity.map((entry) => {
        if (entry.kind !== "comment") {
          return (
            <li key={entry.id} className="pl-[34px] text-[13px] text-ink-3">
              {lineOf(entry)}
            </li>
          );
        }
        const member = members.find(
          (candidate) => candidate.id === entry.memberId,
        );
        return (
          <li key={entry.id} className="m-gm">
            <MemberAvatar member={member} size={30} />
            <div className="min-w-0 flex-1">
              <small>
                {nameOf(entry.memberId)},{" "}
                <time dateTime={entry.at}>{whenOf(entry.at)}</time>
              </small>
              <CommentBody body={entry.body} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
