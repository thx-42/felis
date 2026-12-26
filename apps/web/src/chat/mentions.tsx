import type { OrgGroup, SidebarMember } from "@felis/shared";
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useState,
} from "react";
import { ProfileCard } from "../app-views/profile-card.tsx";
import { MemberMention } from "../avatar/member-mention.tsx";
import "../org/org-tree.css";
import {
  CardMention,
  cardScheme,
  hashedCards,
  type IndexedCard,
  linkHashes,
} from "./card-mention.tsx";
import {
  hashedProjects,
  type NamedProject,
  ProjectMention,
  projectScheme,
} from "./project-mention.tsx";

type Known = {
  members: readonly SidebarMember[];
  workspaceId: string;
  /** The workspace's groups of agents, named as @Name (D-131). */
  groups?: readonly OrgGroup[] | undefined;
  /** The cards of the task boards, named as #Title (D-133). */
  cards?: readonly IndexedCard[] | undefined;
  /** The workspace's projects, named as #name (D-141). */
  projects?: readonly NamedProject[] | undefined;
};

const MentionsContext = createContext<Known | undefined>(undefined);

export const MentionsProvider = MentionsContext.Provider;

/** The space of the conversation around; empty outside of one. */
export const useMentionSpace = () =>
  useContext(MentionsContext)?.workspaceId ?? "";

/** Someone of the conversation's space, by their member id. */
export const useMember = (id: string | undefined) =>
  useContext(MentionsContext)?.members.find((one) => one.id === id);

const scheme = "#mention-";
const groupScheme = "#group-";

const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A handle as it is written in a text, after what may come before it. */
const handlePattern = /(^|[^\w@/])@([a-z][a-z0-9_]{1,31})\b/g;

/** Code, where nothing is a mention. */
const codePattern = /(```[\s\S]*?```|`[^`\n]*`)/;

/** The text cut around the handles it names: as they are typed, in order. */
export function splitMentions(
  text: string,
  members: readonly SidebarMember[],
): { start: number; text: string; member?: SidebarMember }[] {
  const parts: { start: number; text: string; member?: SidebarMember }[] = [];
  let from = 0;
  const cut = (to: number, member?: SidebarMember) => {
    if (to > from) {
      const part = { start: from, text: text.slice(from, to) };
      parts.push(member ? { ...part, member } : part);
    }
    from = to;
  };
  let offset = 0;
  for (const [index, piece] of text.split(codePattern).entries()) {
    for (const found of index % 2 === 1 ? [] : piece.matchAll(handlePattern)) {
      const [all, lead = "", handle] = found;
      const member = members.find((one) => one.handle === handle);
      if (!member) continue;
      const at = offset + found.index;
      cut(at + lead.length);
      cut(at + all.length, member);
    }
    offset += piece.length;
  }
  cut(text.length);
  return parts;
}

/** `@Recherche` becomes a link to its group, longest names first. */
function linkGroups(part: string, groups: readonly OrgGroup[]) {
  const named = [...groups].sort((a, b) => b.name.length - a.name.length);
  if (named.length === 0) return part;
  const pattern = new RegExp(
    `(^|[^\\w@/[])@(${named.map((g) => escaped(g.name)).join("|")})(?![\\p{L}\\p{N}_])`,
    "gu",
  );
  return part.replace(pattern, (all, lead: string, name: string) => {
    const group = named.find((g) => g.name === name);
    return group ? `${lead}[@${name}](${groupScheme}${group.id})` : all;
  });
}

/** `@moka` written in a text becomes a link to its profile (code is left). */
export function linkMentions(
  text: string,
  members: readonly SidebarMember[],
  groups: readonly OrgGroup[] = [],
  cards: readonly IndexedCard[] = [],
  projects: readonly NamedProject[] = [],
) {
  const handles = new Set(members.map((member) => member.handle));
  return text
    .split(codePattern)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : linkHashes(
            linkGroups(
              part.replace(handlePattern, (all, lead, h) =>
                handles.has(h) ? `${lead}[@${h}](${scheme}${h})` : all,
              ),
              groups,
            ),
            // Together, so that a card never cuts a longer project name.
            [...hashedCards(cards), ...hashedProjects(projects)],
          ),
    )
    .join("");
}

/** A handle with its face, as a button opening the profile of who it names. */
export function MentionButton({ handle }: { handle: string }) {
  const known = useContext(MentionsContext);
  const [open, setOpen] = useState(false);
  const person = known?.members.find((member) => member.handle === handle);
  if (!known || !person) return <span>@{handle}</span>;
  return (
    <>
      <MemberMention
        handle={handle}
        member={person}
        onClick={() => setOpen(true)}
      />
      {open ? (
        <ProfileCard
          member={person}
          workspaceId={known.workspaceId}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

/** A member's profile card, opened from their face or name in a message. */
export function useProfileOpener(member: SidebarMember | undefined) {
  const known = useContext(MentionsContext);
  const [open, setOpen] = useState(false);
  const card =
    open && member ? (
      <ProfileCard
        member={member}
        {...(known ? { workspaceId: known.workspaceId } : {})}
        onClose={() => setOpen(false)}
      />
    ) : null;
  return { onOpen: member ? () => setOpen(true) : undefined, card };
}

/** A group named in a message, in its colour. */
function GroupMention({ id }: { id: string }) {
  const group = useContext(MentionsContext)?.groups?.find((g) => g.id === id);
  if (!group) return null;
  return (
    <span
      className={`org-${group.color} rounded-xs bg-[color-mix(in_oklab,var(--g)_15%,transparent)] px-1 font-mono text-[var(--g)]`}
    >
      @{group.name}
    </span>
  );
}

/** Markdown links: a mention opens a profile, any other link stays a link. */
/** A card named in a message, while it is on a board. */
function CardLink({ id, children }: { id: string; children: ReactNode }) {
  const known = useContext(MentionsContext);
  const card = known?.cards?.find((one) => one.id === id);
  if (!known || !card) return <span>{children}</span>;
  return <CardMention card={card} workspaceId={known.workspaceId} />;
}

/** A project named in a message, while it exists. */
function ProjectLink({ id, children }: { id: string; children: ReactNode }) {
  const known = useContext(MentionsContext);
  const found = known?.projects?.find((one) => one.id === id);
  if (!known || !found) return <span>{children}</span>;
  return <ProjectMention project={found} workspaceId={known.workspaceId} />;
}

export function MarkdownLink({ href, children, ...rest }: ComponentProps<"a">) {
  if (typeof href === "string" && href.startsWith(projectScheme)) {
    const id = href.slice(projectScheme.length);
    return <ProjectLink id={id}>{children}</ProjectLink>;
  }
  if (typeof href === "string" && href.startsWith(cardScheme)) {
    return <CardLink id={href.slice(cardScheme.length)}>{children}</CardLink>;
  }
  if (typeof href === "string" && href.startsWith(groupScheme)) {
    return <GroupMention id={href.slice(groupScheme.length)} />;
  }
  if (typeof href === "string" && href.startsWith(scheme)) {
    return <MentionButton handle={href.slice(scheme.length)} />;
  }
  return (
    <a href={href} target="_blank" rel="noreferrer" {...rest}>
      {children}
    </a>
  );
}

export function useGroups(): readonly OrgGroup[] {
  return useContext(MentionsContext)?.groups ?? [];
}

export function useCards(): readonly IndexedCard[] {
  return useContext(MentionsContext)?.cards ?? [];
}

export function useProjects(): readonly NamedProject[] {
  return useContext(MentionsContext)?.projects ?? [];
}

export function useMembers(): readonly SidebarMember[] {
  return useContext(MentionsContext)?.members ?? [];
}

export function useWorkspaceId(): string | undefined {
  return useContext(MentionsContext)?.workspaceId;
}
