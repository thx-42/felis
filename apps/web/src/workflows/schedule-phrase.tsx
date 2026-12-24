import type { TFunction } from "i18next";
import { type ReactElement, type ReactNode, useEffect, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import type { StepState } from "./flow-model.ts";
import { PhraseWord, useOpenWord, WordPanel } from "./phrase-bits.tsx";
import { schedulePanel } from "./schedule-choices.ts";
import {
  describeCron,
  formatClock,
  type Schedule,
  weekdayName,
} from "./schedule-phrase.ts";

type Word = (key: string, hue: number) => ReactElement;

function timedContent(
  schedule: Extract<
    Schedule,
    { kind: "daily" | "weekdays" | "weekly" | "monthly" }
  >,
  t: TFunction<"workflows">,
  language: string,
  word: Word,
): ReactNode {
  const when = word("when", 140);
  const time = word("time", 140);
  const clock = formatClock(schedule.hour, schedule.minute, t, language);
  if (schedule.kind === "daily" || schedule.kind === "weekdays") {
    return (
      <Trans
        t={t}
        i18nKey={`schedule.phrase.${schedule.kind}`}
        values={{ time: clock }}
        components={{ when, time }}
      />
    );
  }
  if (schedule.kind === "weekly") {
    return (
      <Trans
        t={t}
        i18nKey="schedule.phrase.weekly"
        values={{ day: weekdayName(schedule.day, language), time: clock }}
        components={{ when, time }}
      />
    );
  }
  return (
    <Trans
      t={t}
      i18nKey="schedule.phrase.monthly"
      values={{ day: schedule.day, time: clock }}
      components={{ when, day: word("day", 140), time }}
    />
  );
}

function periodicContent(
  schedule: Exclude<
    Schedule,
    { kind: "daily" | "weekdays" | "weekly" | "monthly" }
  >,
  t: TFunction<"workflows">,
  word: Word,
): ReactNode {
  switch (schedule.kind) {
    case "hourly":
      return (
        <Trans
          t={t}
          i18nKey={
            schedule.minute === 0
              ? "schedule.phrase.hourlySharp"
              : "schedule.phrase.hourly"
          }
          values={{ minute: schedule.minute }}
          components={{ when: word("when", 140), minute: word("minute", 140) }}
        />
      );
    case "everyMinutes":
      return (
        <Trans
          t={t}
          i18nKey="schedule.phrase.everyMinutes"
          values={{ count: schedule.step }}
          components={{ when: word("when", 140) }}
        />
      );
    case "minutely":
      return (
        <Trans
          t={t}
          i18nKey="schedule.phrase.minutely"
          components={{ when: word("when", 140) }}
        />
      );
    case "custom":
      return (
        <Trans
          t={t}
          i18nKey="schedule.phrase.custom"
          values={{ cron: schedule.cron }}
          components={{ cron: word("cron", 140) }}
        />
      );
  }
}

function contentOf(
  schedule: Schedule,
  t: TFunction<"workflows">,
  language: string,
  word: Word,
): ReactNode {
  if (
    schedule.kind === "daily" ||
    schedule.kind === "weekdays" ||
    schedule.kind === "weekly" ||
    schedule.kind === "monthly"
  ) {
    return timedContent(schedule, t, language, word);
  }
  return periodicContent(schedule, t, word);
}

/** How often it fires, as a sentence whose words open their choices. */
export function SchedulePhrase({
  cron,
  onChange,
  variant,
  state,
}: {
  cron: string;
  onChange: (cron: string) => void;
  variant: "bubble" | "form";
  state?: StepState | undefined;
}) {
  const { t, i18n } = useTranslation("workflows");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const { open, setOpen, at, toggle } = useOpenWord(variant);
  const [draft, setDraft] = useState(cron);
  useEffect(() => setDraft(cron), [cron]);
  const schedule = describeCron(cron);
  const word: Word = (key, hue) => (
    <PhraseWord
      on={open === key}
      hue={hue}
      state={state}
      onClick={toggle(key)}
    />
  );
  const content = contentOf(schedule, t, language, word);
  const pick = (next: string) => {
    onChange(next);
    setOpen(undefined);
  };
  const panel = schedulePanel({
    open,
    schedule,
    cron,
    language,
    t,
    draft,
    setDraft,
    pick,
  });
  const panelView =
    panel === undefined ? null : (
      <WordPanel panel={panel} variant={variant} left={at.left} top={at.top} />
    );
  if (variant === "bubble") {
    return (
      <>
        {content}
        {panelView}
      </>
    );
  }
  return (
    <div className="wf-trigger-form">
      <p className="m-phr m-gph">{content}</p>
      {panelView}
    </div>
  );
}
