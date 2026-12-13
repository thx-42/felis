import type { ProjectActivity, ProjectSession } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { chartColor } from "../../ui/dither.tsx";
import { lastDays } from "./activity-model.ts";
import { type Bar, BarChart } from "./bar-chart.tsx";
import { workerColors } from "./calendar-card.tsx";
import { RowBars, SegmentedBar } from "./segments.tsx";
import { useDuration, useNumbers } from "./use-format.ts";

function Titled({
  title,
  big,
  small,
  children,
}: {
  title: string;
  big?: string;
  small?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="card flex min-w-0 flex-col gap-1 p-[18px]">
      <h3 className="label">{title}</h3>
      {big === undefined ? null : (
        <p className="text-[32px] font-semibold leading-tight tracking-tight">
          {big} <span className="t3 text-[15px] font-medium">{small}</span>
        </p>
      )}
      {children}
    </div>
  );
}

/** Turns, tokens and lines of the last fortnight, one bar a day. */
export function FortnightCards({ activity }: { activity: ProjectActivity }) {
  const { t } = useTranslation("projects");
  const n = useNumbers();
  const duration = useDuration();
  const days = lastDays(activity.days, new Date());
  const bars = (
    parts: (day: ProjectActivity["days"][number] | undefined) => Bar["parts"],
    text: (day: ProjectActivity["days"][number] | undefined) => string,
  ): Bar[] =>
    days.map(({ date, day }) => ({
      label: String(Number(date.slice(8))),
      text: `${n.day(date)} : ${text(day)}`,
      parts: parts(day),
    }));
  const sum = (read: (d: ProjectActivity["days"][number]) => number) =>
    days.reduce((total, { day }) => total + (day ? read(day) : 0), 0);
  return (
    <>
      <Titled
        title={t("activity.fortnight.turns")}
        big={n.plain(sum((d) => d.turns))}
        small={duration(sum((d) => d.workMs))}
      >
        <BarChart
          bars={bars(
            (d) => [{ value: d?.turns ?? 0, color: chartColor.accent }],
            (d) => t("activity.turns", { count: d?.turns ?? 0 }),
          )}
        />
      </Titled>
      <Titled
        title={t("activity.fortnight.tokens")}
        big={n.compact(sum((d) => d.tokens))}
        small={t("activity.tokensSmall")}
      >
        <BarChart
          bars={bars(
            (d) => [{ value: d?.tokens ?? 0, color: chartColor.teal }],
            (d) => t("activity.tokens", { value: n.compact(d?.tokens ?? 0) }),
          )}
        />
      </Titled>
      <Titled
        title={t("activity.fortnight.lines")}
        big={
          activity.linesKnown ? `+${n.plain(sum((d) => d.linesAdded))}` : "–"
        }
        small={
          activity.linesKnown
            ? `−${n.plain(sum((d) => d.linesRemoved))}`
            : t("activity.linesOff")
        }
      >
        <BarChart
          height={130}
          bars={bars(
            (d) => [
              { value: d?.linesAdded ?? 0, color: chartColor.accent },
              {
                value: d?.linesRemoved ?? 0,
                color: chartColor.teal,
                below: true,
              },
            ],
            (d) =>
              `+${n.plain(d?.linesAdded ?? 0)} −${n.plain(d?.linesRemoved ?? 0)}`,
          )}
        />
        <div className="t2 flex gap-4 text-[12.5px]">
          <span>
            <i className="mr-1.5 inline-block size-2.5 rounded-[3px] bg-accent" />
            {t("activity.added")}
          </span>
          <span>
            <i
              className="mr-1.5 inline-block size-2.5 rounded-[3px]"
              style={{ background: chartColor.teal }}
            />
            {t("activity.removed")}
          </span>
        </div>
      </Titled>
    </>
  );
}

/** Who worked the most, and what state the sessions are in. */
export function CrewCard({
  activity,
  sessions,
  names,
}: {
  activity: ProjectActivity;
  sessions: readonly ProjectSession[];
  names: (memberId: string) => string;
}) {
  const { t } = useTranslation("projects");
  const duration = useDuration();
  const count = (keep: (s: ProjectSession) => boolean) =>
    sessions.filter(keep).length;
  const segments = [
    {
      label: t("code.state.waiting"),
      color: chartColor.warn,
      value: count((s) => s.state === "active" && s.activity === "waiting"),
    },
    {
      label: t("activity.sessionsOpen"),
      color: chartColor.accent,
      value: count((s) => s.state === "active" && s.activity !== "waiting"),
    },
    {
      label: t("code.state.merged"),
      color: chartColor.ok,
      value: count((s) => s.state === "merged"),
    },
    {
      label: t("code.state.closed"),
      color: chartColor.muted,
      value: count((s) => s.state === "closed"),
    },
  ];
  return (
    <Titled title={t("activity.crew")}>
      <div className="pt-2">
        <RowBars
          rows={activity.workers.slice(0, 5).map((worker, index) => ({
            label: names(worker.memberId),
            value: worker.workMs,
            text: duration(worker.workMs),
            color: workerColors[index] ?? chartColor.muted,
          }))}
        />
      </div>
      <h3 className="label mt-4">{t("activity.sessions")}</h3>
      <SegmentedBar segments={segments} />
      <div className="t2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px]">
        {segments.map((part) => (
          <span key={part.label}>
            <i
              className="mr-1.5 inline-block size-2.5 rounded-[3px]"
              style={{ background: part.color }}
            />
            {part.label} {part.value}
          </span>
        ))}
      </div>
    </Titled>
  );
}
