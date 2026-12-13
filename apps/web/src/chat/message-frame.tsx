import type { Run, SidebarMember } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { useRunMood } from "../avatar/run-mood.ts";
import { currentLocale, i18n } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { ModelLabel } from "../models/model-label.tsx";
import { Badge } from "../ui/badge.tsx";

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
}: {
  member: SidebarMember | undefined;
  run?: Run | undefined;
  at?: string | undefined;
}) {
  const { t } = useTranslation("chat");
  const agent = member?.kind === "agent";
  const time = at === undefined ? undefined : timeOf(at);
  return (
    <header className="flex min-h-[22px] flex-wrap items-center gap-2">
      <strong className="text-sm font-semibold text-ink">
        {member?.displayName ?? t("messageFrame.unknownMember")}
      </strong>
      {agent ? (
        <Badge variant="agent" size="tag" className="-ml-0.5">
          {t("messageFrame.agentBadge")}
        </Badge>
      ) : null}
      {run === undefined ? null : (
        <span className="text-xs text-ink-3" title={runTitle(run)}>
          <ModelLabel model={run.model} />
        </span>
      )}
      {time === undefined ? null : (
        <time className="num text-xs font-normal text-ink-3" dateTime={at}>
          {time}
        </time>
      )}
    </header>
  );
}

/**
 * One thing a member put in the thread. Their name and avatar head it, unless
 * it continues the same turn as what is just above.
 */
export function MessageFrame({
  member,
  run,
  at,
  continued,
  writing = false,
  tight = false,
  title,
  above,
  anchor,
  children,
}: {
  /** Over the whole message: the one it answers, as on Discord. */
  above?: ReactNode;
  /** Its id in the page, so a reply can lead to it. */
  anchor?: string | undefined;
  member: SidebarMember | undefined;
  run?: Run | undefined;
  at?: string | undefined;
  continued: boolean;
  writing?: boolean;
  /** A line continuing a line: they stack with hardly any space. */
  tight?: boolean;
  title?: string | undefined;
  children: ReactNode;
}) {
  const mood = useRunMood(run);
  if (continued && above === undefined) {
    return (
      <article
        id={anchor}
        className={cn(
          "group relative ml-11 min-w-0 pr-12 md:pr-8",
          tight ? "-mt-4" : "-mt-2",
        )}
        title={title}
      >
        {children}
      </article>
    );
  }
  return (
    <article
      id={anchor}
      className={cn(
        "group relative grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 py-2 pr-12 md:pr-8",
        // What people wrote stands apart from what agents write.
        member?.kind === "human" && "-mx-3 rounded-lg bg-surface px-3 py-3",
      )}
      title={title}
    >
      {above === undefined ? null : <div className="col-span-2">{above}</div>}
      <MemberAvatar member={member} size={32} writing={writing} mood={mood} />
      <div className="min-w-0 [&>header+*]:mt-0.5">
        <Byline member={member} run={run} at={at} />
        {children}
      </div>
    </article>
  );
}
