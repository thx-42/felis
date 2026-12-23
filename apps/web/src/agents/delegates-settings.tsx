import type { AgentDelegate, AgentDetail, Provider } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import { BrandLogo } from "../models/brand-logo.tsx";
import { prettyModel } from "../models/model-name.ts";
import { providerBrand } from "../models/provider-brand.ts";
import { useModels, useProviders } from "../onboarding/queries.ts";
import { errorText } from "../settings/errors.ts";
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
  const options = [...new Set([...(chosen ? [chosen.model] : []), ...list])];
  return (
    <>
      <Row
        lead={brand === null ? null : <BrandLogo brand={brand} />}
        title={title}
        text={
          models.isError ? (
            <span role="alert" className="text-danger">
              {t("model.modelsError")}
            </span>
          ) : undefined
        }
        aside={
          <Switch
            label={title}
            checked={chosen !== undefined}
            disabled={disabled || (chosen === undefined && list.length === 0)}
            onChange={(on) => onChange(on ? list[0] : undefined)}
          />
        }
      />
      {chosen === undefined ? null : (
        <Row
          title={t("delegates.model", { provider: title })}
          aside={
            <Select
              className="m-stsel"
              label={t("delegates.model", { provider: title })}
              value={chosen.model}
              options={options.map((model) => ({
                id: model,
                label: prettyModel(model),
              }))}
              onChange={onChange}
              disabled={disabled}
            />
          }
        />
      )}
    </>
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
    <section>
      <h3 className="m-sub">{t("delegates.title")}</h3>
      <p className="m-hint2">
        {header.computer === true
          ? t("delegates.help", { name: header.name })
          : t("delegates.needsComputer")}
      </p>
      {error ? (
        <p role="alert" className="m-err">
          {errorText(error)}
        </p>
      ) : null}
      {providers.data?.length === 0 ? (
        <p className="m-none">{t("delegates.none")}</p>
      ) : (
        <Box>
          {providers.data
            // OpenCode's free models take no delegated task (D-410).
            ?.filter((provider) => provider.preset !== "opencode-free")
            .map((provider) => (
              <Choice
                key={provider.id}
                provider={provider}
                chosen={delegates.find(
                  (entry) => entry.provider === provider.name,
                )}
                disabled={save.isPending || header.computer !== true}
                onChange={(model) => set(provider.name, model)}
              />
            ))}
        </Box>
      )}
    </section>
  );
}
