import type { OrgGroup } from "@felis/shared";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { icons } from "../manage/icons.ts";
import { useRoleBook } from "../manage/queries.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { GroupSettings } from "./group-settings.tsx";
import { MemberCard } from "./org-cards.tsx";
import { type Dragged, dragProps, useDropTarget } from "./org-drag.ts";
import { useChangeOrg } from "./org-queries.ts";
import type { MemberCardData } from "./org-tree.ts";
import "./org-tree.css";

export type Frame = {
  workspaceId: string;
  group: OrgGroup;
  chief: MemberCardData | undefined;
  crew: MemberCardData[];
  /** Whom the chief answers to, by name; none at the top. */
  boss: string | undefined;
  open: boolean;
  onOpen: (open: boolean) => void;
  selected: string | undefined;
  onSelect: (memberId: string) => void;
  /** An agent dropped in joins the group; a group moves under its chief. */
  onDrop: (dragged: Dragged) => void;
};

/** A group: a frame in its colour, its name on top, the chief, then its members. */
export function GroupFrame(props: Frame) {
  const { t } = useTranslation(["rooms", "manage"]);
  const { group, chief, crew } = props;
  const book = useRoleBook(props.workspaceId).data;
  const locked = book?.roles.some(
    (role) => role.id === group.id && role.locked,
  );
  const change = useChangeOrg(props.workspaceId);
  const { over, targetProps } = useDropTarget(["agent", "group"], props.onDrop);
  const card = (entry: MemberCardData, isChief: boolean) => (
    <MemberCard
      key={entry.member.id}
      card={entry}
      selected={props.selected === entry.member.id}
      onSelect={() => props.onSelect(entry.member.id)}
      caption={isChief ? t("org.chief") : undefined}
      chief={isChief}
      onMakeChief={
        isChief
          ? undefined
          : () =>
              change.mutate({
                kind: "update",
                groupId: group.id,
                body: { chiefMemberId: entry.member.id },
              })
      }
    />
  );
  return (
    <div className={cn("relative", `org-${group.color}`)}>
      {/* biome-ignore lint/a11y/useSemanticElements: a frame holding buttons cannot itself be a button */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={props.open}
        aria-label={group.name}
        className={cn(
          "org-group relative grid min-w-60 cursor-pointer justify-items-center gap-3 overflow-hidden rounded-lg border px-4 pt-11 pb-4",
          props.open && "org-group-open",
          over && "border-dashed",
        )}
        onClick={() => props.onOpen(!props.open)}
        onKeyDown={(event) => {
          if (event.key === "Enter") props.onOpen(!props.open);
        }}
        {...dragProps({ kind: "group", id: group.id })}
        {...targetProps}
      >
        <span
          aria-hidden
          className="fade fade-corner o-15"
          style={{ "--fade": "var(--group)" } as CSSProperties}
        />
        <span className="org-group-name absolute top-3.5 left-5 flex items-center gap-1.5 text-[13px] font-semibold">
          {group.name}
          <small className="t3 num text-xs">
            {crew.length + (chief ? 1 : 0)}
          </small>
          {locked ? (
            <span
              role="img"
              title={t("manage:lock.title")}
              aria-label={t("manage:lock.title")}
            >
              <LineIcon d={icons.lock} className="size-3.5" />
            </span>
          ) : null}
        </span>
        {chief ? card(chief, true) : null}
        {crew.length > 0 ? (
          <div className="org-group-crew relative flex flex-wrap justify-center gap-2 border-t border-dashed pt-3">
            {crew.map((entry) => card(entry, false))}
          </div>
        ) : null}
        {chief ? null : (
          <p className="t3 relative max-w-52 text-center text-sm">
            {t("org.group.empty")}
          </p>
        )}
      </div>
      {props.open ? (
        <GroupSettings {...props} close={() => props.onOpen(false)} />
      ) : null}
    </div>
  );
}
