import type {
  ArtifactSummary,
  NoteSummary,
  OrgGroup,
  SidebarMember,
  Upload,
} from "@felis/shared";
import { type KeyboardEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { stillHere } from "../app-views/present.ts";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { i18n } from "../i18n/i18n.ts";
import { useSkillList } from "../library/skill-queries.ts";
import type { IndexedCard } from "./card-mention.tsx";
import type { NamedProject } from "./project-mention.tsx";
import "../org/org-tree.css";
import {
  applyToken,
  commands,
  findTrigger,
  type Trigger,
} from "./mention-trigger.ts";
import type { Pick } from "./use-draft.ts";

/** What the menu can offer: who and what lives in the workspace. */
export type SuggestSource = {
  workspaceId: string;
  members: readonly SidebarMember[];
  files: readonly Upload[];
  /** Groups of agents, offered before the members. */
  groups?: readonly OrgGroup[] | undefined;
  artifacts: readonly ArtifactSummary[];
  /** The cards of the task boards, offered first after # (D-133). */
  cards?: readonly IndexedCard[] | undefined;
  /** The workspace's projects, offered after the cards (D-141). */
  projects?: readonly NamedProject[] | undefined;
  /** The library's notes, offered after the projects (D-180). */
  notes?: readonly NoteSummary[] | undefined;
  devtools?: boolean | undefined;
};

type Item = {
  key: string;
  token: string;
  hint: string;
  pick?: Pick;
  /** The member named, shown with their face. */
  member?: SidebarMember;
  /** The group named, shown with its colour. */
  group?: OrgGroup;
};

const limit = 8;

function matches(query: string, ...fields: (string | undefined)[]) {
  const wanted = query.toLowerCase();
  return fields.some((field) => field?.toLowerCase().includes(wanted));
}

/** Groups that have a chief: @Name reaches it (D-131). */
function groupItems(query: string, source: SuggestSource): Item[] {
  return (source.groups ?? [])
    .filter((g) => g.chiefMemberId !== null && matches(query, g.name))
    .map((group) => {
      const token = `@${group.name}`;
      const chief = source.members.find((m) => m.id === group.chiefMemberId);
      return {
        key: `group-${group.id}`,
        token,
        hint: i18n.t("chat:mention.groupHint", {
          chief: chief?.displayName ?? "",
        }),
        group,
        pick: { kind: "group", id: group.id, token },
      };
    });
}

function memberItems(query: string, source: SuggestSource): Item[] {
  return stillHere(source.members)
    .filter((m) => m.handle !== "" && matches(query, m.handle, m.displayName))
    .map((m) => {
      const token = `@${m.handle}`;
      const hint =
        m.kind === "agent"
          ? i18n.t("chat:mention.agentHint", { name: m.displayName })
          : m.displayName;
      return {
        key: m.id,
        token,
        hint,
        member: m,
        pick: { kind: "member", id: m.id, token },
      };
    });
}

function itemsFor(
  trigger: Trigger,
  source: SuggestSource,
  skills: { name: string; description: string }[],
): Item[] {
  const { query } = trigger;
  if (trigger.char === "/") {
    return commands
      .filter((command) => command.startsWith(query.toLowerCase()))
      .filter((name) => name !== "devtools" || source.devtools === true)
      .map((name) => ({
        key: name,
        token: `/${name}`,
        hint: i18n.t(`chat:commands.${name}`),
      }));
  }
  if (trigger.char === "@") {
    return [...groupItems(query, source), ...memberItems(query, source)];
  }
  if (trigger.char === "#") return namedThings(query, source);
  return skills
    .filter((skill) => matches(query, skill.name, skill.description))
    .map((skill) => {
      const token = `$${skill.name}`;
      return {
        key: skill.name,
        token,
        hint: skill.description,
        pick: { kind: "skill", id: skill.name, token },
      };
    });
}

/** After #, the projects: each opens its IDE once sent (D-141). */
function projectItems(query: string, source: SuggestSource): Item[] {
  return (source.projects ?? [])
    .filter((project) => matches(query, project.name))
    .map((project): Item => {
      const token = `#${project.name}`;
      return {
        key: `project-${project.id}`,
        token,
        hint: i18n.t("chat:mention.projectHint"),
        pick: { kind: "project", id: project.id, token },
      };
    });
}

/** After #, the library's notes: their text goes to the agent with the message (D-180). */
function noteItems(query: string, source: SuggestSource): Item[] {
  return (source.notes ?? [])
    .filter((note) => matches(query, note.title))
    .map((note): Item => {
      const token = `#${note.title}`;
      return {
        key: `note-${note.path}`,
        token,
        hint: i18n.t("chat:mention.noteHint"),
        pick: { kind: "note", id: note.path, token },
      };
    });
}

/** After #: the cards of the boards, the projects, the artifacts, then the files. */
function namedThings(query: string, source: SuggestSource): Item[] {
  const cards = (source.cards ?? [])
    .filter((card) => matches(query, card.title))
    .map((card): Item => {
      const token = `#${card.title}`;
      return {
        key: `card-${card.id}`,
        token,
        hint: i18n.t("chat:mention.cardHint", {
          board: card.boardName,
          column: card.columnName,
        }),
        pick: { kind: "card", id: card.id, token },
      };
    });
  const artifacts = source.artifacts
    .filter((artifact) => matches(query, artifact.title))
    .map((artifact): Item => {
      const token = `#${artifact.title}`;
      const kind = artifact.kind === "app" ? "artifactApp" : "artifactDesign";
      return {
        key: artifact.id,
        token,
        hint: i18n.t(`chat:mention.${kind}`),
        pick: { kind: "artifact", id: artifact.id, token },
      };
    });
  const files = source.files
    .filter((file) => matches(query, file.name))
    .map((file): Item => {
      const token = `#${file.name}`;
      return {
        key: file.id,
        token,
        hint: file.mediaType,
        pick: { kind: "file", id: file.id, token },
      };
    });
  return [
    ...cards,
    ...projectItems(query, source),
    ...noteItems(query, source),
    ...artifacts,
    ...files,
  ];
}

/**
 * The menu under the caret for / @ # $ : the keys move in it, Enter or Tab
 * writes the token and remembers what it names. Shift+Enter stays a new line.
 */
export function useMentionMenu(input: {
  source: SuggestSource | undefined;
  text: string;
  caret: number;
  onApply: (next: { text: string; caret: number }, pick?: Pick) => void;
}) {
  const { source, text, caret } = input;
  const [active, setActive] = useState(0);
  const [closedAt, setClosedAt] = useState<string | undefined>(undefined);
  const trigger = source ? findTrigger(text, caret) : undefined;
  const skills = useSkillList(source?.workspaceId ?? "", trigger?.char === "$");
  const items =
    trigger && source && closedAt !== text
      ? itemsFor(trigger, source, skills.data ?? []).slice(
          0,
          // The commands are few and the menu scrolls: none stays hidden.
          trigger.char === "/" ? commands.length : limit,
        )
      : [];
  const open = items.length > 0;
  const current = Math.min(active, items.length - 1);

  function choose(item: Item | undefined): void {
    if (!item || !trigger) return;
    input.onApply(applyToken(text, trigger, caret, item.token), item.pick);
    setActive(0);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): boolean {
    if (!open) return false;
    const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
    const move = moves[event.key];
    if (move !== undefined) {
      setActive((current + move + items.length) % items.length);
    } else if (
      (event.key === "Enter" &&
        !event.shiftKey &&
        !event.nativeEvent.isComposing) ||
      event.key === "Tab"
    ) {
      choose(items[current]);
    } else if (event.key === "Escape") {
      setClosedAt(text);
    } else {
      return false;
    }
    event.preventDefault();
    return true;
  }

  const menu = open ? (
    <MentionList items={items} active={current} onChoose={choose} />
  ) : null;
  return { menu, onKeyDown, open };
}

function MentionList({
  items,
  active,
  onChoose,
}: {
  items: Item[];
  active: number;
  onChoose: (item: Item) => void;
}) {
  const { t } = useTranslation("chat");
  return (
    <div
      role="listbox"
      aria-label={t("mention.suggestions")}
      className="pop absolute bottom-full left-0 z-20 mb-2 max-h-72 w-full max-w-md overflow-y-auto p-1.5"
    >
      {items.map((item, index) => (
        <div
          tabIndex={-1}
          key={item.key}
          role="option"
          aria-selected={index === active}
          className={`row min-h-[var(--touch)] cursor-pointer md:min-h-10${index === active ? " on" : ""}`}
          onMouseDown={(event) => {
            event.preventDefault();
            onChoose(item);
          }}
        >
          {item.member ? <MemberAvatar member={item.member} size={24} /> : null}
          {item.group ? (
            <span
              aria-hidden
              className={`org-${item.group.color} org-dot h-3 w-3 flex-none rounded-full`}
            />
          ) : null}
          <span className="font-mono text-sm font-medium text-ink">
            {item.token}
          </span>
          <span className="t3 truncate text-xs">{item.hint}</span>
        </div>
      ))}
    </div>
  );
}
