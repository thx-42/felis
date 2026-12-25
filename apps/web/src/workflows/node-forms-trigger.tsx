import type { SensorView } from "@felis/shared";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";
import { SelectField, TextField } from "./node-forms-fields.tsx";
import type { TriggerConfig, TriggerNode } from "./phrase-text.ts";
import { sensorChoices, useWorkspaceSensors } from "./sensor-options.ts";
import { TriggerPhrase } from "./trigger-phrase.tsx";

export function SensorField({
  kind,
  sensor,
  onChange,
}: {
  kind: SensorView["kind"] | readonly SensorView["kind"][];
  sensor: string;
  onChange: (sensor: string) => void;
}): JSX.Element {
  const { t } = useTranslation("workflows");
  const sensors = useWorkspaceSensors();
  return (
    <SelectField
      label={t("forms.sensor")}
      value={sensor}
      options={sensorChoices(sensors, kind, sensor, t("forms.choose"))}
      onChange={onChange}
    />
  );
}

/** The settings of a trigger: its phrase, then the cron field when it has one. */
export function TriggerForm({
  node,
  onChange,
}: {
  node: TriggerNode;
  onChange: (config: TriggerConfig) => void;
}): JSX.Element {
  const { t } = useTranslation("workflows");
  return (
    <div className="wf-trigger-settings">
      <TriggerPhrase node={node} variant="form" onChange={onChange} />
      {node.type === "schedule" ? (
        <details className="wf-adv">
          <summary>{t("forms.schedule.advanced")}</summary>
          <TextField
            label={t("forms.schedule.cron")}
            value={node.config.cron}
            maxLength={120}
            onChange={(cron) => onChange({ ...node.config, cron })}
          />
        </details>
      ) : null}
    </div>
  );
}
