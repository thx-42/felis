import type { CodeSettings, Provider } from "@felis/shared";
import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Row } from "../kit/row.tsx";
import { BrandLogo } from "../models/brand-logo.tsx";
import { prettyModel } from "../models/model-name.ts";
import { providerBrand } from "../models/provider-brand.ts";
import { useModels, useProviders } from "../onboarding/queries.ts";
import { Select, type SelectOption } from "../ui/select.tsx";
import type { CodePartProps } from "./code-parts.ts";
import { accountName } from "./relay-section.tsx";

type ResponderChoice = {
  provider: string;
  model: string;
  effort?: "low" | "medium" | "high" | "xhigh";
};

function choiceOf(settings: CodeSettings): ResponderChoice {
  const responder = settings.defaultResponder;
  if (responder?.kind !== "model") return { provider: "", model: "" };
  return {
    provider: responder.provider,
    model: responder.model,
    ...(responder.effort === undefined ? {} : { effort: responder.effort }),
  };
}

function responderModel(choice: ResponderChoice) {
  return {
    kind: "model" as const,
    provider: choice.provider,
    model: choice.model,
    ...(choice.effort === undefined ? {} : { effort: choice.effort }),
  };
}

function responderOptions(
  providers: readonly Provider[],
  current: string,
  agentLabel: string,
): SelectOption[] {
  const list = providers.map((entry): SelectOption => {
    const { brand } = providerBrand(entry.preset);
    return {
      id: entry.name,
      label: accountName(entry),
      icon: brand === null ? undefined : <BrandLogo brand={brand} />,
    };
  });
  const missing =
    current !== "" && !providers.some((entry) => entry.name === current)
      ? [{ id: current, label: current }]
      : [];
  return [{ id: "", label: agentLabel }, ...list, ...missing];
}

function useFirstModel(
  choice: ResponderChoice,
  models: readonly string[],
  setChoice: Dispatch<SetStateAction<ResponderChoice>>,
  onChange: CodePartProps["onChange"],
) {
  useEffect(() => {
    if (choice.provider === "" || choice.model !== "" || models.length === 0)
      return;
    const first = models[0];
    if (first === undefined) return;
    const next = { ...choice, model: first };
    setChoice(next);
    onChange({ defaultResponder: responderModel(next) });
  }, [choice, models, setChoice, onChange]);
}

function ResponderProviderRow({
  value,
  options,
  disabled,
  onPick,
}: {
  value: string;
  options: readonly SelectOption[];
  disabled: boolean;
  onPick: (id: string) => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <Row
      title={t("code.fields.responder")}
      text={t("code.fields.responderHint")}
      aside={
        <Select
          className="m-stsel"
          label={t("code.fields.responder")}
          value={value}
          disabled={disabled}
          options={options}
          onChange={onPick}
        />
      }
    />
  );
}

function ResponderModelRow({
  value,
  options,
  disabled,
  onPick,
}: {
  value: string;
  options: readonly SelectOption[];
  disabled: boolean;
  onPick: (id: string) => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <Row
      title={t("code.fields.responderModel")}
      aside={
        <Select
          className="m-stsel"
          label={t("code.fields.responderModel")}
          value={value}
          disabled={disabled}
          options={options}
          onChange={onPick}
        />
      }
    />
  );
}

export function DefaultResponder({
  workspaceId,
  settings,
  disabled,
  onChange,
}: Pick<CodePartProps, "workspaceId" | "settings" | "disabled" | "onChange">) {
  const { t } = useTranslation("settings");
  const [choice, setChoice] = useState<ResponderChoice>(() =>
    choiceOf(settings),
  );
  const providers = (useProviders(workspaceId).data ?? []).filter(
    (entry) => providerBrand(entry.preset).label !== "ElevenLabs",
  );
  const chosen = providers.find((entry) => entry.name === choice.provider);
  const models = useModels(chosen?.id).data?.models ?? [];
  useFirstModel(choice, models, setChoice, onChange);
  const pickProvider = (id: string) => {
    if (id === "") {
      setChoice({ provider: "", model: "" });
      onChange({ defaultResponder: null });
      return;
    }
    setChoice({
      provider: id,
      model: "",
      ...(choice.effort === undefined ? {} : { effort: choice.effort }),
    });
  };
  const pickModel = (model: string) => {
    const next = { ...choice, model };
    setChoice(next);
    onChange({ defaultResponder: responderModel(next) });
  };
  const modelOptions = [...new Set([choice.model, ...models])]
    .filter((id) => id !== "")
    .map((id) => ({ id, label: prettyModel(id) }));
  return (
    <>
      <ResponderProviderRow
        value={choice.provider}
        options={responderOptions(
          providers,
          choice.provider,
          t("code.fields.responderAgent"),
        )}
        disabled={disabled}
        onPick={pickProvider}
      />
      {choice.provider === "" ? null : (
        <ResponderModelRow
          value={choice.model}
          options={modelOptions}
          disabled={disabled || (choice.model === "" && models.length === 0)}
          onPick={pickModel}
        />
      )}
    </>
  );
}
