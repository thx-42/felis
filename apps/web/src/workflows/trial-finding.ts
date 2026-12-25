import type { WorkflowTrialStep } from "@felis/shared";
import type { TFunction } from "i18next";
import { currentLocale } from "../i18n/i18n.ts";

const MAX = 60;

/** One line of what a trial step found, short enough for the agent's bubble. */
function clip(value: string): string {
  const line = value.trim().replace(/\s+/g, " ");
  return line.length > MAX ? line.slice(0, MAX).trimEnd() : line;
}

function clockOf(value: string): string | undefined {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return new Intl.DateTimeFormat(currentLocale(), {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

const preferred = [
  "text",
  "title",
  "question",
  "instructions",
  "input",
  "script",
  "path",
  "url",
  "body",
];

function wouldFinding(
  step: WorkflowTrialStep,
  t: TFunction<"workflows">,
): string {
  const entries = Object.entries(step.inputs).filter(
    ([, value]) => value.trim() !== "",
  );
  const ordered = [
    ...preferred.flatMap((key) =>
      entries.filter(([name]) => name === key).map(([, value]) => value),
    ),
    ...entries
      .filter(([key, value]) => {
        const trimmed = value.trim();
        return (
          !preferred.includes(key) &&
          !trimmed.startsWith("{") &&
          !trimmed.startsWith("[")
        );
      })
      .map(([, value]) => value),
  ];
  const values = ordered.map(clip);
  if (values.length === 0) return t("trial.would");
  return t("trial.wouldWith", { value: values.slice(0, 2).join(" · ") });
}

function doneFinding(
  output: Record<string, string>,
  t: TFunction<"workflows">,
): string {
  const { status, body, time, reply, output: text, content } = output;
  if (time !== undefined) {
    const clock = clockOf(time);
    if (clock !== undefined) return clock;
  }
  if (status !== undefined && body !== undefined) {
    return t("trial.http", { status, body: clip(body) });
  }
  const found =
    reply ??
    text ??
    content ??
    body ??
    Object.values(output).find((value) => value.trim() !== "");
  return found === undefined || found.trim() === ""
    ? t("trial.done")
    : clip(found);
}

/** What the chat says beside the phrase for one step of the trial. */
export function trialFinding(
  step: WorkflowTrialStep,
  t: TFunction<"workflows">,
): string {
  switch (step.status) {
    case "failed":
      return clip(step.error ?? t("trial.failed"));
    case "skipped":
      return t("trial.skipped");
    case "would":
      return wouldFinding(step, t);
    case "done":
      if (step.branch !== null) return t(`branches.${step.branch}`);
      return doneFinding(step.output, t);
  }
}
