import type { CardAssignee, OrgGroup, SidebarMember } from "@felis/shared";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useTranslation } from "react-i18next";
import { stillHere } from "../app-views/present.ts";
import "../org/org-tree.css";
import { Face } from "../picker/face.tsx";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";

const tag = "chip";

const keyOf = (assignee: CardAssignee) =>
  assignee.kind === "member"
    ? `member:${assignee.memberId}`
    : `group:${assignee.groupId}`;

function RemoveButton({
  name,
  onRemove,
}: {
  name: string;
  onRemove: () => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <button
      type="button"
      aria-label={t("board.card.assignees.remove", { name })}
      onClick={onRemove}
      className="icon-btn size-6 flex-none"
    >
      <CloseIcon size={14} />
    </button>
  );
}

function AssigneeRow({
  assignee,
  members,
  groups,
  onRemove,
}: {
  assignee: CardAssignee;
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
  onRemove: () => void;
}) {
  const { t } = useTranslation("rooms");
  if (assignee.kind === "member") {
    const member = members.find((entry) => entry.id === assignee.memberId);
    if (!member) return null;
    return (
      <li className="chip h-[30px] gap-2 pl-1 pr-1.5">
        <Face one={member} size={20} />
        <RemoveButton name={member.displayName} onRemove={onRemove} />
      </li>
    );
  }
  const group = groups.find((entry) => entry.id === assignee.groupId);
  if (!group) return null;
  return (
    <li className="flex items-center gap-1">
      <span className={`org-${group.color} ${tag}`}>
        <span aria-hidden className="org-dot h-2.5 w-2.5 rounded-full" />
        {group.name}
      </span>
      <span className="t3 text-xs">{t("board.card.assignees.team")}</span>
      <RemoveButton name={group.name} onRemove={onRemove} />
    </li>
  );
}

function TeamEntry({
  group,
  checked,
  onToggle,
}: {
  group: OrgGroup;
  checked: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <DropdownMenu.CheckboxItem
      checked={checked}
      onSelect={(event) => {
        event.preventDefault();
        onToggle();
      }}
      className="flex cursor-pointer select-none items-start gap-2 rounded-sm px-3 py-2 text-sm outline-none data-[highlighted]:bg-hover"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={`org-${group.color} ${tag} self-start`}>
          <span aria-hidden className="org-dot h-2.5 w-2.5 rounded-full" />
          {group.name}
        </span>
        <span className="t3 text-xs">{t("board.card.assignees.teamHint")}</span>
      </span>
      <DropdownMenu.ItemIndicator className="text-accent">
        ✓
      </DropdownMenu.ItemIndicator>
    </DropdownMenu.CheckboxItem>
  );
}

function MemberEntry({
  member,
  checked,
  onToggle,
}: {
  member: SidebarMember;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <DropdownMenu.CheckboxItem
      checked={checked}
      onSelect={(event) => {
        event.preventDefault();
        onToggle();
      }}
      className="flex cursor-pointer select-none items-start gap-2 rounded-sm px-3 py-2 text-sm outline-none data-[highlighted]:bg-hover"
    >
      <Face one={member} size={24} />
      <DropdownMenu.ItemIndicator className="text-accent">
        ✓
      </DropdownMenu.ItemIndicator>
    </DropdownMenu.CheckboxItem>
  );
}

function AssignMenu({
  assignees,
  members,
  groups,
  onChange,
  disabled,
}: {
  assignees: readonly CardAssignee[];
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
  onChange: (assignees: CardAssignee[]) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation("rooms");
  const assigned = new Set(assignees.map(keyOf));
  const toggle = (assignee: CardAssignee) => {
    const key = keyOf(assignee);
    onChange(
      assigned.has(key)
        ? assignees.filter((entry) => keyOf(entry) !== key)
        : [...assignees, assignee],
    );
  };
  const ordered = stillHere(members).sort((left, right) =>
    left.kind === right.kind ? 0 : left.kind === "agent" ? -1 : 1,
  );
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild disabled={disabled}>
        <Button variant="secondary" size="sm">
          {t("board.card.assignees.assign")}
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={4}
          className="pop z-40 max-h-80 w-72 overflow-auto p-1 text-ink"
        >
          <DropdownMenu.Label className="t3 px-3 py-1.5 text-xs">
            {t("board.card.assignees.teams")}
          </DropdownMenu.Label>
          {groups.map((group) => {
            const assignee: CardAssignee = {
              kind: "group",
              groupId: group.id,
            };
            return (
              <TeamEntry
                key={group.id}
                group={group}
                checked={assigned.has(keyOf(assignee))}
                onToggle={() => toggle(assignee)}
              />
            );
          })}
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Label className="t3 px-3 py-1.5 text-xs">
            {t("board.card.assignees.members")}
          </DropdownMenu.Label>
          {ordered.map((member) => {
            const assignee: CardAssignee = {
              kind: "member",
              memberId: member.id,
            };
            return (
              <MemberEntry
                key={member.id}
                member={member}
                checked={assigned.has(keyOf(assignee))}
                onToggle={() => toggle(assignee)}
              />
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** Who works on a card: members or whole teams, with an assign menu. */
export function CardAssignees({
  assignees,
  members,
  groups,
  onChange,
  disabled = false,
}: {
  assignees: readonly CardAssignee[];
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
  onChange: (assignees: CardAssignee[]) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation("rooms");
  return (
    <section>
      <h3 className="eyebrow mb-2.5">{t("board.card.assignees.title")}</h3>
      {assignees.length === 0 ? (
        <p className="t3 text-[13px]">{t("board.card.assignees.empty")}</p>
      ) : (
        <ul className="flex list-none flex-wrap items-center gap-2">
          {assignees.map((assignee) => (
            <AssigneeRow
              key={keyOf(assignee)}
              assignee={assignee}
              members={members}
              groups={groups}
              onRemove={() =>
                onChange(
                  assignees.filter((entry) => keyOf(entry) !== keyOf(assignee)),
                )
              }
            />
          ))}
        </ul>
      )}
      <div className="mt-2.5">
        <AssignMenu
          assignees={assignees}
          members={members}
          groups={groups}
          onChange={onChange}
          disabled={disabled}
        />
      </div>
    </section>
  );
}
