import type { GoalDetail, OrgGroup, SidebarMember } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Markdown } from "../chat/markdown.tsx";
import { Criteria, TurnsBar } from "./goal-bits.tsx";
import { GoalDeals } from "./goal-deals.tsx";
import type { useGoalAction } from "./goal-queries.ts";
import { ReopenButton } from "./goal-reopen.tsx";
import { rootPart } from "./goal-state.ts";
import { GoalTalk } from "./goal-talk.tsx";
import { GoalTeam } from "./goal-team.tsx";

type Action = ReturnType<typeof useGoalAction>;

/** A Markdown link; its address may hold one level of parentheses. */
const linkPattern =
  /(?<!!)\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"]*")?\)/g;

/** The links a report holds: its deliverables, one click away. */
export function deliverablesOf(
  report: string,
): { label: string; href: string }[] {
  const found: { label: string; href: string }[] = [];
  const seen = new Set<string>();
  for (const match of report.matchAll(linkPattern)) {
    const label = match[1]?.trim().replace(/[`*_]/g, "");
    const href = match[2]?.trim();
    if (!label || !href || !/^https?:\/\//i.test(href) || !URL.canParse(href))
      continue;
    const key = `${href}\n${label}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ label, href });
  }
  return found;
}

function CheckIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M10 14a4.5 4.5 0 0 0 6.4 0l2.6-2.6a4.5 4.5 0 0 0-6.4-6.4L11 6.6M14 10a4.5 4.5 0 0 0-6.4 0L5 12.6a4.5 4.5 0 0 0 6.4 6.4L13 17.4" />
    </svg>
  );
}

function Deliverable({ label, href }: { label: string; href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="flex items-center gap-2.5 min-h-11 rounded-md border border-line-2 bg-raised px-3.5 py-2.5 text-sm hover:border-accent/60 hover:bg-hover"
    >
      <span className="text-accent">
        <LinkIcon />
      </span>
      <span className="font-medium [overflow-wrap:anywhere]">{label}</span>
    </a>
  );
}

/** A final standalone link already has its own button below the report. */
function reportBody(report: string, links: ReturnType<typeof deliverablesOf>) {
  const text = report.trimEnd();
  const start = text.lastIndexOf("\n") + 1;
  const last = text.slice(start);
  return links.some(({ label, href }) => last === `[${label}](${href})`)
    ? text.slice(0, start).trimEnd()
    : report;
}

function ResultCard({
  workspaceId,
  goal,
  report,
}: {
  workspaceId: string;
  goal: GoalDetail;
  report: string | null;
}) {
  const { t } = useTranslation("goals");
  const root = rootPart(goal);
  const links = report === null ? [] : deliverablesOf(report);
  const body = reportBody(report ?? "", links);
  const title = /^#{1,2} +([^\n]+)\n+/.exec(body);
  return (
    <section
      aria-label={t("report")}
      className="relative overflow-hidden rounded-[18px] border border-ok/30"
      style={{
        background:
          "linear-gradient(180deg, color-mix(in srgb, var(--ok) 8%, transparent), var(--surface) 60%)",
      }}
    >
      <span
        className="fade fade-down o-10 [--fade:var(--ok)]"
        aria-hidden="true"
      />
      <div className="relative flex flex-col gap-5 p-5 md:p-7">
        <header className="flex flex-wrap items-start gap-4">
          <span
            aria-hidden="true"
            className="grid size-11 flex-none place-items-center rounded-[14px] bg-ok/15 text-ok"
          >
            <CheckIcon />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-ok">
              {t("doneIn", { count: goal.turnsUsed })}
            </p>
            <h2 className="mt-0.5 text-[22px] font-semibold tracking-[-0.01em] [overflow-wrap:anywhere] md:text-[24px]">
              {title?.[1] ?? root.title}
            </h2>
          </div>
          <ReopenButton workspaceId={workspaceId} goal={goal} />
        </header>
        {!body ? null : (
          <Markdown
            text={title ? body.slice(title[0].length) : body}
            className="text-[15.5px] leading-[1.7] text-ink-2"
          />
        )}
        {links.length === 0 ? null : (
          <div className="flex flex-wrap gap-2.5">
            {links.map((link) => (
              <Deliverable
                key={`${link.href}\n${link.label}`}
                label={link.label}
                href={link.href}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function SideSection({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <span className="label">{label}</span>
      {children}
    </section>
  );
}

function Effort({ goal }: { goal: GoalDetail }) {
  const { t } = useTranslation("goals");
  return (
    <SideSection label={t("effort")}>
      <p className="num text-[13px]">
        {t("turnsOf", {
          used: goal.turnsUsed,
          max: goal.maxTurns,
          count: goal.turnsUsed,
        })}
      </p>
      <span className="flex">
        <TurnsBar used={goal.turnsUsed} max={goal.maxTurns} />
      </span>
    </SideSection>
  );
}

function DoneAside({
  goal,
  members,
  groups,
}: {
  goal: GoalDetail;
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
}) {
  const { t } = useTranslation("goals");
  const root = rootPart(goal);
  return (
    <aside className="flex min-h-0 flex-col gap-5 border-t border-line p-5 md:overflow-y-auto md:border-t-0 md:border-l md:p-6">
      <SideSection label={t("reachedWhen")}>
        <Criteria list={root.criteria} />
      </SideSection>
      <SideSection label={t("team")}>
        <GoalTeam
          goal={goal}
          members={members}
          groups={groups}
          showTitle={false}
        />
      </SideSection>
      <Effort goal={goal} />
      {goal.agreements.length > 0 ? (
        <GoalDeals goal={goal} members={members} />
      ) : null}
    </aside>
  );
}

/** Reached: the result first, whole, with its links, then the talk and the facts. */
export function GoalDone({
  workspaceId,
  goal,
  members,
  groups,
  action,
}: {
  workspaceId: string;
  goal: GoalDetail;
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
  action: Action;
}) {
  const { t } = useTranslation("goals");
  const root = rootPart(goal);
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_300px] md:overflow-hidden">
      <div className="flex min-h-0 flex-col gap-5 p-4 md:overflow-y-auto md:p-7">
        <ResultCard
          workspaceId={workspaceId}
          goal={goal}
          report={root.report}
        />
        {(goal.messages.length > 0 || goal.parts.some((part) => part.asks)) && (
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-ink-2">{t("talk")}</h3>
            <GoalTalk
              workspaceId={workspaceId}
              goal={goal}
              members={members}
              action={action}
              embedded
            />
          </section>
        )}
      </div>
      <DoneAside goal={goal} members={members} groups={groups} />
    </div>
  );
}
