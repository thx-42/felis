import type { Provider } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Row } from "../kit/row.tsx";
import { BrandLogo } from "../models/brand-logo.tsx";
import { ModelIcon } from "../models/model-label.tsx";
import { prettyModel } from "../models/model-name.ts";
import { providerBrand } from "../models/provider-brand.ts";
import { useModels, useProviders } from "../onboarding/queries.ts";
import { useAiSettings } from "../settings/ai-queries.ts";
import { Select, type SelectOption } from "../ui/select.tsx";

/** Readable names; the exact id when two would read the same. */
function optionLabels(models: readonly string[]): [string, string][] {
  const pretty = models.map(prettyModel);
  return models.map((model, index) => {
    const label = pretty[index] ?? model;
    const twice = pretty.indexOf(label) !== pretty.lastIndexOf(label);
    return [model, twice ? `${label} (${model})` : label];
  });
}

function providerOption(entry: Provider, group: string): SelectOption {
  const { label, brand } = providerBrand(entry.preset);
  const named = [entry.preset, label].includes(entry.name);
  return {
    id: entry.name,
    label: named ? label : `${label} · ${entry.name}`,
    icon: brand === null ? undefined : <BrandLogo brand={brand} />,
    group,
  };
}

type PickerProps = {
  workspaceId: string;
  provider: string;
  model: string;
  onChange: (patch: { provider?: string; model?: string }) => void;
};

/** What can be picked in a workspace: its providers, then the models of the chosen one. */
function useChoices(workspaceId: string, provider: string, model: string) {
  const { t } = useTranslation("agents");
  const providers = useProviders(workspaceId);
  const list = providers.data ?? [];
  // The agent file names its provider; the models route takes its id.
  const chosen = list.find((entry) => entry.name === provider);
  const models = useModels(chosen?.id);
  const hidden = useAiSettings(workspaceId).data?.settings.hiddenModels ?? [];
  const isHidden = (id: string) =>
    id !== model &&
    hidden.some((one) => one.provider === provider && one.model === id);
  const isPlan = (entry: Provider) => providerBrand(entry.preset).subscription;
  return {
    providers: [
      ...list
        .filter((entry) => !isPlan(entry))
        .map((entry) => providerOption(entry, t("model.apiKeys"))),
      ...list
        .filter(isPlan)
        .map((entry) => providerOption(entry, t("model.subscriptions"))),
    ],
    models: optionLabels(
      (models.data?.models ?? []).filter((id) => !isHidden(id)),
    ).map(([id, label]) => ({
      id,
      label,
      icon: <ModelIcon model={id} />,
    })),
    waiting: provider === "" || models.isPending,
    providersFailed: providers.isError,
    modelsFailed: models.isError,
    none: providers.isSuccess && list.length === 0,
  };
}

function ProviderSelect({
  choices,
  provider,
  onChange,
  className,
}: Pick<PickerProps, "provider" | "onChange"> & {
  choices: ReturnType<typeof useChoices>;
  className?: string;
}) {
  const { t } = useTranslation("agents");
  return (
    <Select
      {...(className && { className })}
      label={t("model.provider")}
      placeholder={t("model.chooseProvider")}
      value={provider}
      options={choices.providers}
      onChange={(name) => onChange({ provider: name, model: "" })}
    />
  );
}

function ModelSelect({
  choices,
  model,
  onChange,
  className,
}: Pick<PickerProps, "model" | "onChange"> & {
  choices: ReturnType<typeof useChoices>;
  className?: string;
}) {
  const { t } = useTranslation("agents");
  return (
    <Select
      {...(className && { className })}
      label={t("model.model")}
      placeholder={t("model.chooseModel")}
      value={model}
      options={choices.models}
      disabled={choices.waiting}
      onChange={(id) => onChange({ model: id })}
    />
  );
}

function Trouble({ text }: { text: string }) {
  return (
    <p role="alert" className="m-err">
      {text}
    </p>
  );
}

/** The provider and model an agent file names, as two fields. */
export function ModelPicker({ workspaceId, ...props }: PickerProps) {
  const { t } = useTranslation("agents");
  const choices = useChoices(workspaceId, props.provider, props.model);
  return (
    <>
      <ProviderSelect choices={choices} {...props} />
      {choices.providersFailed ? (
        <Trouble text={t("model.providersError")} />
      ) : null}
      {choices.none ? <p className="m-none">{t("model.noProvider")}</p> : null}
      <ModelSelect choices={choices} {...props} />
      {choices.modelsFailed ? <Trouble text={t("model.modelsError")} /> : null}
    </>
  );
}

/** The same two choices, as lines of a settings page. */
export function ModelRows({ workspaceId, ...props }: PickerProps) {
  const { t } = useTranslation("agents");
  const choices = useChoices(workspaceId, props.provider, props.model);
  return (
    <>
      <Row
        title={t("model.provider")}
        text={
          choices.providersFailed
            ? t("model.providersError")
            : choices.none
              ? t("model.noProvider")
              : undefined
        }
        aside={
          <ProviderSelect choices={choices} className="m-stsel" {...props} />
        }
      />
      <Row
        title={t("model.model")}
        text={choices.modelsFailed ? t("model.modelsError") : undefined}
        aside={<ModelSelect choices={choices} className="m-stsel" {...props} />}
      />
    </>
  );
}
