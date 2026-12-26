import type { Run, SidebarMember } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { useRunMood } from "../avatar/run-mood.ts";
import { currentLocale, i18n } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { ModelLabel } from "../models/model-label.tsx";
import { Badge } from "../ui/badge.tsx";
import { useMember, useProfileOpener } from "./mentions.tsx";
import { useThreadLook } from "./thread-look.ts";

export function timeOf(iso: string): string | undefined {
  if (iso.length === 0) return undefined;
  const date = new Date(iso);
  if (Number.isNaN(date.valueOf())) return undefined;
  return new Intl.DateTimeFormat(currentLocale(), {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function runTitle(run: Run | undefined): string | undefined {
  if (run === undefined) return undefined;
  const used = run.usage;
  const tokens =
    used === null
      ? ""
      : i18n.t("chat:messageFrame.runTokens", {
          input: used.inputTokens ?? 0,
          output: used.outputTokens ?? 0,
        });
  return `${run.model}${tokens}`;
}

export function Byline({
  member,
  run,
  at,
  onOpenProfile,
}: {
  member: SidebarMember | undefined;
  run?: Run | undefined;
  at?: string | undefined;
  /** Given by a frame that also opens the profile from the avatar. */
  onOpenProfile?: (() => void) | undefined;
}) {
  const { t } = useTranslation("chat");
  const own = useProfileOpener(member);
  const onOpen = onOpenProfile ?? own.onOpen;
  const agent = member?.kind === "agent";
  const time = at === undefined ? undefined : timeOf(at);
  const name = member?.displayName ?? t("messageFrame.unknownMember");
  return (
    <header className="flex min-h-[22px] flex-wrap items-baseline gap-2 text-[13px] text-ink-3">
      {onOpen === undefined ? (
        <strong className="text-sm font-semibold text-ink">{name}</strong>
      ) : (
        <button
          type="button"
          onClick={onOpen}
          className="text-sm font-semibold text-ink hover:underline"
        >
          {name}
        </button>
      )}
      {own.card}
      {agent ? (
        <Badge variant="agent" size="tag" className="-ml-0.5 opacity-80">
          {t("messageFrame.agentBadge")}
        </Badge>
      ) : null}
      {time === undefined ? null : (
        <time className="num text-xs font-normal text-ink-3" dateTime={at}>
          {time}
        </time>
      )}
      {run === undefined ? null : (
        <span
          className="hidden items-center gap-1 text-xs text-ink-3 group-focus-within:inline-flex group-hover:inline-flex"
          title={runTitle(run)}
        >
          <span aria-hidden="true">·</span>
          <ModelLabel model={run.model} />
        </span>
      )}
    </header>
  );
}

/**
 * One thing a member put in the thread. Among several, their name opens their
 * group and their face closes it; one's own words sit at the right.
 */
export function MessageFrame({
  member,
  run,
  at,
  continued,
  last = true,
  writing = false,
  title,
  above,
  anchor,
  forMemberId,
  children,
}: {
  /** The human an agent wrote it for: « Cookie, for Teo » (D-427). */
  forMemberId?: string | undefined;
  /** Over the message: the one it answers, as on Discord. */
  above?: ReactNode;
  /** Its id in the page, so a reply can lead to it. */
  anchor?: string | undefined;
  member: SidebarMember | undefined;
  run?: Run | undefined;
  at?: string | undefined;
  continued: boolean;
  /** Nothing of the same author follows it. */
  last?: boolean;
  writing?: boolean;
  title?: string | undefined;
  children: ReactNode;
}) {
  const { t } = useTranslation("chat");
  const look = useThreadLook();
  const mood = useRunMood(run);
  const profile = useProfileOpener(member);
  const mine = member !== undefined && member.id === look.self;
  const owner = useMember(forMemberId);
  // Signed by both, even where a talk of two needs no name.
  const named = (look.group || owner !== undefined) && !mine;
  const author = member?.displayName ?? t("messageFrame.unknownMember");
  const name = owner
    ? t("messageFrame.forOwner", { agent: author, owner: owner.displayName })
    : author;
  const time = at === undefined ? undefined : timeOf(at);
  const said = [time, title ?? runTitle(run)].filter(Boolean).join(" · ");
  const face = (
    <MemberAvatar member={member} size={30} writing={writing} mood={mood} />
  );
  return (
    <article
      id={anchor}
      className={cn("m-msg", mine && "m-own", named && "m-named")}
      title={said || undefined}
    >
      {continued ? null : named ? (
        <Named name={name} onOpen={profile.onOpen} />
      ) : (
        <span className="sr-only">{name}</span>
      )}
      {above}
      {children}
      {named && last ? (
        profile.onOpen === undefined ? (
          <span className="m-gav">{face}</span>
        ) : (
          <button
            type="button"
            className="m-gav"
            onClick={profile.onOpen}
            aria-label={t("messageFrame.openProfile", { name: author })}
          >
            {face}
          </button>
        )
      ) : null}
      {profile.card}
    </article>
  );
}

function Named({
  name,
  onOpen,
}: {
  name: string;
  onOpen: (() => void) | undefined;
}) {
  return onOpen === undefined ? (
    <span className="m-nm">{name}</span>
  ) : (
    <button type="button" className="m-nm" onClick={onOpen}>
      {name}
    </button>
  );
}
