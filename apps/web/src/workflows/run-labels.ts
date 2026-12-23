import type { WorkflowRunView } from "@felis/shared";
import type { TFunction } from "i18next";
import { timeLabel } from "./run-cells.ts";

function sameDay(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

/** « Aujourd’hui », « Hier », or the date of an older run. */
export function runDay(
  iso: string,
  locale: string,
  t: TFunction<"workflows">,
): string {
  const date = new Date(iso);
  const now = new Date();
  if (sameDay(date, now)) return t("runs.today");
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) return t("runs.yesterday");
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
  }).format(date);
}

export function runMoment(
  iso: string,
  locale: string,
  t: TFunction<"workflows">,
): string {
  return `${runDay(iso, locale, t)}, ${timeLabel(iso, locale)}`;
}

/** « Réussi à 08:00 », « En cours depuis 08:00 ». */
export function runAtLabel(
  run: Pick<WorkflowRunView, "startedAt" | "status">,
  locale: string,
  t: TFunction<"workflows">,
): string {
  const status = t(`runStatus.${run.status}`);
  const time = timeLabel(run.startedAt, locale);
  return run.status === "running" || run.status === "waiting"
    ? t("runs.since", { status, time })
    : t("runs.at", { status, time });
}

export function runDurationSeconds(run: WorkflowRunView): number {
  const start = new Date(run.startedAt).getTime();
  const end =
    run.endedAt === null ? Date.now() : new Date(run.endedAt).getTime();
  return Math.max(0, Math.round((end - start) / 1000));
}

export function runDetails(
  run: WorkflowRunView,
  t: TFunction<"workflows">,
): string {
  const steps = t("runs.steps", { count: run.steps.length });
  const duration = t("runs.durationSeconds", {
    seconds: runDurationSeconds(run),
  });
  return t("runs.details", { steps, duration });
}

export function runMomentLabel(
  run: Pick<WorkflowRunView, "startedAt" | "status">,
  locale: string,
  t: TFunction<"workflows">,
): string {
  return t("rail.selected", {
    time: runMoment(run.startedAt, locale, t),
    status: t(`runStatus.${run.status}`),
  });
}

export function statusHue(status: WorkflowRunView["status"]): number {
  switch (status) {
    case "done":
      return 140;
    case "failed":
      return 20;
    case "running":
      return 245;
    case "waiting":
    case "interrupted":
      return 50;
    case "silent":
      return 75;
  }
}
