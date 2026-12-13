import type { Provider } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { BrandLogo } from "../models/brand-logo.tsx";
import { ModelIcon } from "../models/model-label.tsx";
import { prettyModel } from "../models/model-name.ts";
import { providerBrand } from "../models/provider-brand.ts";
import { useModels, useProviders } from "../onboarding/queries.ts";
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

/** The provider and model an agent file names. */
export function ModelPicker({
  workspaceId,
  provider,
  model,
  onChange,
}: {
  workspaceId: string;
  provider: string;
  model: string;
  onChange: (patch: { provider?: string; model?: string }) => void;
}) {
  const { t } = useTranslation("agents");
  const providers = useProviders(workspaceId);
  const list = providers.data ?? [];
  // The agent file names its provider; the models route takes its id.
  const chosen = list.find((entry) => entry.name === provider);
  const models = useModels(chosen?.id);
  const paid = list.filter(
    (entry) => !providerBrand(entry.preset).subscription,
  );
  const plans = list.filter(
    (entry) => providerBrand(entry.preset).subscription,
  );
  const providerOptions = [
    ...paid.map((entry) => providerOption(entry, t("model.apiKeys"))),
    ...plans.map((entry) => providerOption(entry, t("model.subscriptions"))),
  ];
  const modelOptions = optionLabels(models.data?.models ?? []).map(
    ([id, label]) => ({ id, label, icon: <ModelIcon model={id} /> }),
  );
  return (
    <>
      <Select
        label={t("model.provider")}
        placeholder={t("model.chooseProvider")}
        value={provider}
        options={providerOptions}
        onChange={(name) => onChange({ provider: name, model: "" })}
      />
      {providers.isError ? (
        <p role="alert" className="text-sm text-danger">
          {t("model.providersError")}
        </p>
      ) : null}
      {providers.isSuccess && list.length === 0 ? (
        <p className="t3 text-sm">{t("model.noProvider")}</p>
      ) : null}
      <Select
        label={t("model.model")}
        placeholder={t("model.chooseModel")}
        value={model}
        options={modelOptions}
        disabled={provider === "" || models.isPending}
        onChange={(id) => onChange({ model: id })}
      />
      {models.isError ? (
        <p role="alert" className="text-sm text-danger">
          {t("model.modelsError")}
        </p>
      ) : null}
    </>
  );
}
