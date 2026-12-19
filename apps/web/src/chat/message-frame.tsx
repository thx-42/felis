import type { Run, SidebarMember } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { useRunMood } from "../avatar/run-mood.ts";
import { currentLocale, i18n } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { ModelLabel } from "../models/model-label.tsx";
import { Badge } from "../ui/badge.tsx";
import { useProfileOpener } from "./mentions.tsx";

function timeOf(iso: string): string | undefined {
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
 * One thing a member put in the thread. Their name and avatar head their
 * group, unless it continues what is just above.
 */
export function MessageFrame({
  member,
  run,
  at,
  continued,
  writing = false,
  title,
  above,
  anchor,
  children,
}: {
  /** Over the message: the one it answers, as on Discord. */
  above?: ReactNode;
  /** Its id in the page, so a reply can lead to it. */
  anchor?: string | undefined;
  member: SidebarMember | undefined;
  run?: Run | undefined;
  at?: string | undefined;
  continued: boolean;
  writing?: boolean;
  title?: string | undefined;
  children: ReactNode;
}) {
  const { t } = useTranslation("chat");
  const mood = useRunMood(run);
  const profile = useProfileOpener(member);
  const body = (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1",
        continued ? undefined : "pt-0.5",
      )}
    >
      {continued ? null : (
        <Byline
          member={member}
          run={run}
          at={at}
          onOpenProfile={profile.onOpen}
        />
      )}
      {above}
      {children}
    </div>
  );
  if (continued) {
    return (
      <article
        id={anchor}
        className="group relative ml-14 min-w-0 md:pr-8"
        title={title}
      >
        {body}
      </article>
    );
  }
  return (
    <article
      id={anchor}
      className="group relative grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 md:pr-8"
      title={title}
    >
      {profile.onOpen === undefined ? (
        <div className="self-start">
          <MemberAvatar
            member={member}
            size={44}
            writing={writing}
            mood={mood}
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={profile.onOpen}
          aria-label={t("messageFrame.openProfile", {
            name: member?.displayName,
          })}
          className="self-start rounded-md"
        >
          <MemberAvatar
            member={member}
            size={44}
            writing={writing}
            mood={mood}
          />
        </button>
      )}
      {profile.card}
      {body}
    </article>
  );
}
