import type { AgentDelegate, AgentDetail, Provider } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { BrandLogo } from "../models/brand-logo.tsx";
import { prettyModel } from "../models/model-name.ts";
import { providerBrand } from "../models/provider-brand.ts";
import { useModels, useProviders } from "../onboarding/queries.ts";
import { errorText } from "../settings/errors.ts";
import { Card } from "../ui/card.tsx";
import { Select } from "../ui/select.tsx";
import { useSetDelegates } from "./queries.ts";

function Choice({
  provider,
  chosen,
  disabled,
  onChange,
}: {
  provider: Provider;
  chosen: AgentDelegate | undefined;
  disabled: boolean;
  onChange: (model: string | undefined) => void;
}) {
  const { t } = useTranslation("agents");
  const models = useModels(provider.id);
  const list = models.data?.models ?? [];
  const { brand, label } = providerBrand(provider.preset);
  const named = [provider.preset, label].includes(provider.name);
  const title = named ? label : `${label} · ${provider.name}`;
  return (
    <li className="card flex flex-col gap-2 p-3 text-sm">
      <label className="flex items-center gap-2 font-semibold">
        <input
          type="checkbox"
          checked={chosen !== undefined}
          disabled={disabled || (chosen === undefined && list.length === 0)}
          onChange={() => onChange(chosen ? undefined : list[0])}
        />
        {brand === null ? null : <BrandLogo brand={brand} />}
        {title}
      </label>
      {chosen === undefined ? null : (
        <Select
          label={t("delegates.model", { provider: title })}
          value={chosen.model}
          options={[...new Set([chosen.model, ...list])].map((model) => ({
            id: model,
            label: prettyModel(model),
          }))}
          onChange={onChange}
          disabled={disabled}
        />
      )}
      {models.isError ? (
        <p role="alert" className="text-danger">
          {t("model.modelsError")}
        </p>
      ) : null}
    </li>
  );
}

/** An agent's page, "Outils": the providers its sub-agents may run on. */
export function DelegatesSettings({ detail }: { detail: AgentDetail }) {
  const { t } = useTranslation("agents");
  const providers = useProviders(detail.workspaceId);
  const save = useSetDelegates(detail.id);
  const { header } = detail.file;
  const delegates = header.delegates ?? [];
  const set = (name: string, model: string | undefined) => {
    const others = delegates.filter((entry) => entry.provider !== name);
    save.mutate(model ? [...others, { provider: name, model }] : others);
  };
  const error = providers.error ?? save.error;
  return (
    <Card className="flex flex-col gap-3">
      <h3 className="h2">{t("delegates.title")}</h3>
      <p className="t3 text-sm">{t("delegates.help", { name: header.name })}</p>
      {header.computer === true ? null : (
        <p className="t3 text-sm">{t("delegates.needsComputer")}</p>
      )}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(error)}
        </p>
      ) : null}
      {providers.data?.length === 0 ? (
        <p className="t3 text-sm">{t("delegates.none")}</p>
      ) : null}
      <ul className="grid gap-2 sm:grid-cols-2">
        {providers.data?.map((provider) => (
          <Choice
            key={provider.id}
            provider={provider}
            chosen={delegates.find((entry) => entry.provider === provider.name)}
            disabled={save.isPending || header.computer !== true}
            onChange={(model) => set(provider.name, model)}
          />
        ))}
      </ul>
    </Card>
  );
}
