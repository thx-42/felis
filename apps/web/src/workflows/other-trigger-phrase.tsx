import type { SensorView } from "@felis/shared";
import type { TFunction } from "i18next";
import type { ReactElement, ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import type { StepState } from "./flow-model.ts";
import {
  type PhraseChoice,
  type PhrasePanel,
  PhraseWord,
  useOpenWord,
  WordPanel,
} from "./phrase-bits.tsx";
import {
  sensorNameOf,
  type TriggerConfig,
  type TriggerNode,
} from "./phrase-text.ts";
import { sensorChoices, useWorkspaceSensors } from "./sensor-options.ts";

type Variant = "bubble" | "form";
type Word = (key: string, hue: number) => ReactElement;
type OtherNode = Exclude<TriggerNode, { type: "schedule" }>;

function useWords(variant: Variant, state: StepState | undefined) {
  const { open, setOpen, at, toggle } = useOpenWord(variant);
  const word: Word = (key, hue) => (
    <PhraseWord
      on={open === key}
      hue={hue}
      state={state}
      onClick={toggle(key)}
    />
  );
  return { open, setOpen, at, word };
}

function Surface({
  variant,
  content,
  panel,
  at,
}: {
  variant: Variant;
  content: ReactNode;
  panel: PhrasePanel | undefined;
  at: { left: number; top: number };
}) {
  const view =
    panel === undefined ? null : (
      <WordPanel panel={panel} variant={variant} left={at.left} top={at.top} />
    );
  if (variant === "bubble") {
    return (
      <>
        {content}
        {view}
      </>
    );
  }
  return (
    <div className="wf-trigger-form">
      <p className="m-phr m-gph">{content}</p>
      {view}
    </div>
  );
}

function sensorChoiceList(
  sensors: readonly SensorView[],
  kinds: SensorView["kind"] | readonly SensorView["kind"][],
  sensor: string,
  t: TFunction<"workflows">,
  setSensor: (sensor: string) => void,
  close: () => void,
): PhraseChoice[] {
  return sensorChoices(sensors, kinds, sensor, t("forms.choose")).map(
    ({ value, label }) => ({
      id: value,
      label,
      current: value === sensor,
      onPick: () => {
        setSensor(value);
        close();
      },
    }),
  );
}

function leadChoiceList(
  minutes: number,
  t: TFunction<"workflows">,
  setLead: (minutes: number) => void,
  close: () => void,
): PhraseChoice[] {
  const presets = [0, 5, 15, 30, 60];
  const values = presets.includes(minutes)
    ? presets
    : [...presets, minutes].sort((a, b) => a - b);
  return values.map((value) => ({
    id: String(value),
    label:
      value === 0
        ? t("trigger.lead.atStart")
        : t("trigger.lead.minutes", { count: value }),
    current: value === minutes,
    onPick: () => {
      setLead(value);
      close();
    },
  }));
}

function SensorOnlyPhrase({
  i18nKey,
  kinds,
  sensor,
  sensors,
  onChange,
  variant,
  state,
}: {
  i18nKey: "trigger.phrase.mail" | "trigger.phrase.webhook";
  kinds: SensorView["kind"] | readonly SensorView["kind"][];
  sensor: string;
  sensors: readonly SensorView[];
  onChange: (sensor: string) => void;
  variant: Variant;
  state: StepState | undefined;
}) {
  const { t } = useTranslation("workflows");
  const { open, setOpen, at, word } = useWords(variant, state);
  const content = (
    <Trans
      t={t}
      i18nKey={i18nKey}
      values={{ sensor: sensorNameOf(sensors, sensor) }}
      components={{ sensor: word("sensor", 200) }}
    />
  );
  const panel: PhrasePanel | undefined =
    open === "sensor"
      ? {
          question: t("trigger.question.sensor"),
          choices: sensorChoiceList(sensors, kinds, sensor, t, onChange, () =>
            setOpen(undefined),
          ),
        }
      : undefined;
  return <Surface variant={variant} content={content} panel={panel} at={at} />;
}

function CalendarPhrase({
  sensor,
  minutes,
  sensors,
  onChange,
  variant,
  state,
}: {
  sensor: string;
  minutes: number;
  sensors: readonly SensorView[];
  onChange: (config: Extract<TriggerConfig, { sensor: string }>) => void;
  variant: Variant;
  state: StepState | undefined;
}) {
  const { t } = useTranslation("workflows");
  const { open, setOpen, at, word } = useWords(variant, state);
  const lead =
    minutes === 0
      ? t("trigger.lead.atStart")
      : t("trigger.lead.minutes", { count: minutes });
  const content = (
    <Trans
      t={t}
      i18nKey="trigger.phrase.calendar"
      values={{ sensor: sensorNameOf(sensors, sensor), lead }}
      components={{ sensor: word("sensor", 200), lead: word("lead", 140) }}
    />
  );
  let panel: PhrasePanel | undefined;
  if (open === "sensor") {
    panel = {
      question: t("trigger.question.sensor"),
      choices: sensorChoiceList(
        sensors,
        "caldav",
        sensor,
        t,
        (next) => onChange({ sensor: next, minutesBefore: minutes }),
        () => setOpen(undefined),
      ),
    };
  } else if (open === "lead") {
    panel = {
      question: t("trigger.question.lead"),
      choices: leadChoiceList(
        minutes,
        t,
        (next) => onChange({ sensor, minutesBefore: next }),
        () => setOpen(undefined),
      ),
    };
  }
  return <Surface variant={variant} content={content} panel={panel} at={at} />;
}

function ManualPhrase({ variant }: { variant: Variant }) {
  const { t } = useTranslation("workflows");
  const text = t("trigger.phrase.manual");
  return (
    <Surface
      variant={variant}
      content={text}
      panel={undefined}
      at={{ left: 0, top: 0 }}
    />
  );
}

/** The triggers that are not a schedule: a mail, a webhook, a calendar or a hand. */
export function OtherTriggerPhrase({
  node,
  onChange,
  variant,
  state,
}: {
  node: OtherNode;
  onChange: (config: TriggerConfig) => void;
  variant: Variant;
  state: StepState | undefined;
}) {
  const sensors = useWorkspaceSensors();
  switch (node.type) {
    case "manual":
      return <ManualPhrase variant={variant} />;
    case "mail":
    case "webhook": {
      const sensor = node.config.sensor;
      return (
        <SensorOnlyPhrase
          i18nKey={
            node.type === "mail"
              ? "trigger.phrase.mail"
              : "trigger.phrase.webhook"
          }
          kinds={node.type === "mail" ? ["imap", "gmail"] : "webhook"}
          sensor={sensor}
          sensors={sensors}
          variant={variant}
          state={state}
          onChange={(next) => onChange({ sensor: next })}
        />
      );
    }
    case "calendar": {
      const { sensor, minutesBefore } = node.config;
      return (
        <CalendarPhrase
          sensor={sensor}
          minutes={minutesBefore}
          sensors={sensors}
          variant={variant}
          state={state}
          onChange={(config) => onChange(config)}
        />
      );
    }
  }
}
