import type { ModelChoice, Provider } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Box, IconButton } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import { BrandLogo } from "../models/brand-logo.tsx";
import { prettyModel } from "../models/model-name.ts";
import { providerBrand } from "../models/provider-brand.ts";
import { useModels } from "../onboarding/queries.ts";
import { Select } from "../ui/select.tsx";
import { useAiSettings, useSaveAiSettings } from "./ai-queries.ts";
import { errorText } from "./errors.ts";

export function accountName(entry: Provider): string {
  const { label } = providerBrand(entry.preset);
  const named = [entry.preset, label].includes(entry.name);
  return named ? label : `${label} · ${entry.name}`;
}

/** One relay: the model it answers with, its place in the line. */
function Relay({
  provider,
  model,
  first,
  last,
  disabled,
  onModel,
  onMove,
  onRemove,
}: {
  provider: Provider;
  model: string;
  first: boolean;
  last: boolean;
  disabled: boolean;
  onModel: (model: string) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation("settings");
  const models = useModels(provider.id).data?.models ?? [];
  const { brand } = providerBrand(provider.preset);
  const name = accountName(provider);
  return (
    <Row
      className="flex-wrap"
      lead={brand === null ? null : <BrandLogo brand={brand} />}
      title={name}
      aside={
        <span className="ml-auto flex items-center gap-[5px]">
          <Select
            className="m-stsel"
            label={t("relay.model", { name })}
            value={model}
            disabled={disabled}
            options={[...new Set([model, ...models])].map((id) => ({
              id,
              label: prettyModel(id),
            }))}
            onChange={onModel}
          />
          <IconButton
            name="up"
            label={t("relay.up", { name })}
            disabled={disabled || first}
            onClick={() => onMove(-1)}
          />
          <IconButton
            name="down"
            label={t("relay.down", { name })}
            disabled={disabled || last}
            onClick={() => onMove(1)}
          />
          <IconButton
            name="x"
            label={t("relay.remove", { name })}
            disabled={disabled}
            onClick={onRemove}
          />
        </span>
      }
    />
  );
}

function moved(line: readonly ModelChoice[], from: number, by: -1 | 1) {
  const next = [...line];
  const [one] = next.splice(from, 1);
  if (one) next.splice(from + by, 0, one);
  return next;
}

/** Adds an account to the line, with its first model until another is picked. */
function AddRelay({
  provider,
  onAdd,
}: {
  provider: Provider;
  onAdd: (choice: ModelChoice) => void;
}) {
  const [model] = useModels(provider.id).data?.models ?? [];
  return (
    <button
      type="button"
      className="m-bt m-sm"
      disabled={model === undefined}
      onClick={() => model && onAdd({ provider: provider.name, model })}
    >
      {accountName(provider)}
    </button>
  );
}

/** The accounts that take over, in their order. */
function Line({
  relay,
  able,
  disabled,
  onChange: set,
}: {
  relay: readonly ModelChoice[];
  able: readonly Provider[];
  disabled: boolean;
  onChange: (next: ModelChoice[]) => void;
}) {
  return relay.map((choice, index) => {
    const provider = able.find((one) => one.name === choice.provider);
    if (!provider) return null;
    return (
      <Relay
        key={choice.provider}
        provider={provider}
        model={choice.model}
        first={index === 0}
        last={index === relay.length - 1}
        disabled={disabled}
        onModel={(model) =>
          set(relay.map((one) => (one === choice ? { ...one, model } : one)))
        }
        onMove={(by) => set(moved(relay, index, by))}
        onRemove={() => set(relay.filter((one) => one !== choice))}
      />
    );
  });
}

/** What happens when an account has nothing left: wait, or the next one answers. */
export function RelaySection({
  workspaceId,
  providers,
}: {
  workspaceId: string;
  providers: readonly Provider[];
}) {
  const { t } = useTranslation("settings");
  const view = useAiSettings(workspaceId).data;
  const save = useSaveAiSettings(workspaceId);
  if (!view) return null;
  const { settings, canEdit } = view;
  // Voice services answer nothing.
  const able = providers.filter((one) => one.preset !== "elevenlabs");
  const { relay } = settings;
  const rest = able.filter(
    (one) => !relay.some((choice) => choice.provider === one.name),
  );
  const disabled = !canEdit || save.isPending;
  const set = (next: ModelChoice[]) =>
    save.mutate({ ...settings, relay: next });
  return (
    <section>
      <Box title={t("relay.title")}>
        <Line relay={relay} able={able} disabled={disabled} onChange={set} />
        <Row
          title={relay.length === 0 ? t("relay.wait") : t("relay.next")}
          text={able.length < 2 ? t("relay.none") : t("relay.hint")}
        />
        {relay.length === 0 ? null : (
          <Row
            title={t("relay.warn")}
            aside={
              <Switch
                label={t("relay.warn")}
                checked={settings.warnSwitch}
                disabled={disabled}
                onChange={(warnSwitch) =>
                  save.mutate({ ...settings, warnSwitch })
                }
              />
            }
          />
        )}
        {!canEdit || able.length < 2 || rest.length === 0 ? null : (
          <Row
            className="flex-wrap"
            title={t("relay.add")}
            aside={
              <span className="ml-auto flex flex-wrap justify-end gap-2">
                {rest.map((one) => (
                  <AddRelay
                    key={one.id}
                    provider={one}
                    onAdd={(choice) => set([...relay, choice])}
                  />
                ))}
              </span>
            }
          />
        )}
      </Box>
      {save.error ? (
        <p role="alert" className="m-err">
          {errorText(save.error)}
        </p>
      ) : null}
    </section>
  );
}
