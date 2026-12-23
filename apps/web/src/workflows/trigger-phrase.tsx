import type { StepState } from "./flow-model.ts";
import { OtherTriggerPhrase } from "./other-trigger-phrase.tsx";
import type { TriggerConfig, TriggerNode } from "./phrase-text.ts";
import { SchedulePhrase } from "./schedule-phrase.tsx";

export type TriggerPhraseProps = {
  node: TriggerNode;
  onChange: (config: TriggerConfig) => void;
  variant?: "bubble" | "form" | undefined;
  state?: StepState | undefined;
};

/** The start of an automation, written as a phrase whose words open their choices. */
export function TriggerPhrase({
  node,
  onChange,
  variant = "bubble",
  state,
}: TriggerPhraseProps) {
  if (node.type === "schedule") {
    return (
      <SchedulePhrase
        cron={node.config.cron}
        onChange={(cron) => onChange({ cron })}
        variant={variant}
        state={state}
      />
    );
  }
  return (
    <OtherTriggerPhrase
      node={node}
      onChange={onChange}
      variant={variant}
      state={state}
    />
  );
}
