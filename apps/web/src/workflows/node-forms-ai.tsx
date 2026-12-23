import type { JSX } from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { HandleSelect } from "../picker/handle-select.tsx";
import {
  type ConfigOf,
  type FocusBinding,
  Hint,
  SwitchField,
  TextAreaField,
  TextField,
} from "./node-forms-fields.tsx";

export function AgentForm({
  config,
  onChange,
  register,
  agents,
}: {
  config: ConfigOf<"agent">;
  onChange: (config: ConfigOf<"agent">) => void;
  register: FocusBinding;
  agents: readonly string[];
}): JSX.Element {
  const { t } = useTranslation("workflows");
  return (
    <>
      <HandleSelect
        label={t("forms.agent.agent")}
        value={config.agent}
        handles={agents}
        kind="agent"
        placeholder={t("forms.choose")}
        onChange={(agent) => onChange({ ...config, agent })}
      />
      <TextAreaField
        label={t("forms.agent.input")}
        value={config.input}
        rows={2}
        onFocus={register}
        onChange={(input) => onChange({ ...config, input })}
      />
      <TextAreaField
        label={t("forms.agent.instructions")}
        value={config.instructions}
        rows={4}
        onFocus={register}
        onChange={(instructions) => onChange({ ...config, instructions })}
      />
      <SwitchField
        label={t("forms.agent.maySkip")}
        checked={config.maySkip}
        onChange={(maySkip) => onChange({ ...config, maySkip })}
      />
      <Hint>{t("forms.agent.maySkipHint")}</Hint>
      <SwitchField
        label={t("forms.agent.withTools")}
        checked={config.withTools}
        onChange={(withTools) => onChange({ ...config, withTools })}
      />
      <Hint>{t("forms.agent.withToolsHint")}</Hint>
    </>
  );
}

function parseFields(text: string): string[] {
  return text
    .split(",")
    .map((field) => field.trim())
    .filter((field) => field !== "");
}

export function QuarantineForm({
  config,
  onChange,
  agents,
}: {
  config: ConfigOf<"quarantine">;
  onChange: (config: ConfigOf<"quarantine">) => void;
  agents: readonly string[];
}): JSX.Element {
  const { t } = useTranslation("workflows");
  const [raw, setRaw] = useState(() => config.fields.join(", "));

  function changeFields(text: string): void {
    setRaw(text);
    onChange({ ...config, fields: parseFields(text) });
  }

  return (
    <>
      <HandleSelect
        label={t("forms.quarantine.agent")}
        value={config.agent}
        handles={agents}
        kind="agent"
        placeholder={t("forms.choose")}
        onChange={(agent) => onChange({ ...config, agent })}
      />
      <TextField
        label={t("forms.quarantine.fields")}
        value={raw}
        onChange={changeFields}
      />
    </>
  );
}
