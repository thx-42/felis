import type { JSX } from "react";
import { useTranslation } from "react-i18next";
import { HandleSelect } from "../picker/handle-select.tsx";
import {
  type Choice,
  type ConfigOf,
  type FocusBinding,
  NumberField,
  SelectField,
  TextField,
} from "./node-forms-fields.tsx";

const operators = ["equals", "contains", "matches", "gt", "lt"] as const;
type IfOperator = Extract<ConfigOf<"if">, { mode: "rule" }>["operator"];

function asOperator(value: string): IfOperator {
  return operators.find((operator) => operator === value) ?? "equals";
}

export function IfForm({
  config,
  onChange,
  register,
  agents,
}: {
  config: ConfigOf<"if">;
  onChange: (config: ConfigOf<"if">) => void;
  register: FocusBinding;
  agents: readonly string[];
}): JSX.Element {
  const { t } = useTranslation("workflows");
  const operatorChoices: Choice[] = operators.map((operator) => ({
    value: operator,
    label: t(`operators.${operator}`),
  }));

  return (
    <>
      <SelectField
        label={t("forms.if.mode")}
        value={config.mode}
        options={[
          { value: "rule", label: t("forms.if.rule") },
          { value: "model", label: t("forms.if.model") },
        ]}
        onChange={(mode) =>
          onChange(
            mode === "rule"
              ? { mode: "rule", value: "", operator: "equals", expected: "" }
              : { mode: "model", agent: agents[0] ?? "", question: "" },
          )
        }
      />
      {config.mode === "rule" ? (
        <>
          <TextField
            label={t("forms.if.value")}
            value={config.value}
            maxLength={2000}
            onFocus={register}
            onChange={(value) => onChange({ ...config, value })}
          />
          <SelectField
            label={t("forms.if.operator")}
            value={config.operator}
            options={operatorChoices}
            onChange={(operator) =>
              onChange({ ...config, operator: asOperator(operator) })
            }
          />
          <TextField
            label={t("forms.if.expected")}
            value={config.expected}
            maxLength={2000}
            onFocus={register}
            onChange={(expected) => onChange({ ...config, expected })}
          />
        </>
      ) : (
        <>
          <HandleSelect
            label={t("forms.if.agent")}
            value={config.agent}
            handles={agents}
            kind="agent"
            placeholder={t("forms.choose")}
            onChange={(agent) => onChange({ ...config, agent })}
          />
          <TextField
            label={t("forms.if.question")}
            value={config.question}
            maxLength={2000}
            onFocus={register}
            onChange={(question) => onChange({ ...config, question })}
          />
        </>
      )}
    </>
  );
}

export function WaitForm({
  config,
  onChange,
}: {
  config: ConfigOf<"wait">;
  onChange: (config: ConfigOf<"wait">) => void;
}): JSX.Element {
  const { t } = useTranslation("workflows");
  return (
    <>
      <SelectField
        label={t("forms.wait.mode")}
        value={"minutes" in config ? "minutes" : "until"}
        options={[
          { value: "minutes", label: t("forms.wait.delay") },
          { value: "until", label: t("forms.wait.time") },
        ]}
        onChange={(mode) =>
          onChange(mode === "minutes" ? { minutes: 1 } : { until: "09:00" })
        }
      />
      {"minutes" in config ? (
        <NumberField
          label={t("forms.wait.minutes")}
          value={config.minutes}
          min={1}
          max={10_080}
          onChange={(minutes) => onChange({ minutes })}
        />
      ) : (
        <TextField
          label={t("forms.wait.until")}
          type="time"
          value={config.until}
          onChange={(until) => onChange({ until })}
        />
      )}
    </>
  );
}
