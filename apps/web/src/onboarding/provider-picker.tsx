import { apiKeyPresetSchema, type ProviderPreset } from "@felis/shared";
import { Command } from "cmdk";
import { useTranslation } from "react-i18next";
import { BrandLogo } from "../models/brand-logo.tsx";
import { providerBrand } from "../models/provider-brand.ts";

const free = ["opencode-free"] as const;
const subscriptions = ["chatgpt", "claude"] as const;

/** Every provider one can think with; a new API joins by joining the enum. */
const apiKeys = apiKeyPresetSchema.options.filter(
  (preset) => preset !== "elevenlabs",
);

export type Choice =
  | (typeof free)[number]
  | (typeof subscriptions)[number]
  | (typeof apiKeys)[number];

function Item({
  preset,
  label,
  selected,
  configured,
  onSelect,
}: {
  preset: ProviderPreset;
  label: string;
  selected: boolean;
  configured: boolean;
  onSelect: () => void;
}) {
  const { brand } = providerBrand(preset);
  const { t } = useTranslation("onboarding");
  return (
    <Command.Item
      value={preset}
      keywords={[label]}
      onSelect={onSelect}
      aria-current={selected}
    >
      <span aria-hidden="true" className="mono grid size-5 place-items-center">
        {brand === null ? "{}" : <BrandLogo brand={brand} />}
      </span>
      <span className="flex-1">{label}</span>
      {configured ? (
        <span className="text-ok" title={t("providers.state.connected")}>
          ✓
        </span>
      ) : null}
    </Command.Item>
  );
}

/** The name a provider is listed under. */
export function useChoiceLabel() {
  const { t } = useTranslation("onboarding");
  return (preset: Choice) =>
    preset === "chatgpt" || preset === "claude" || preset === "opencode-free"
      ? t(`providers.subscription.${preset}`)
      : t(`providers.preset.${preset}.label`);
}

export function ProviderPicker({
  value,
  configured,
  onChange,
}: {
  value: Choice | undefined;
  /** Presets already added, ticked in the list. */
  configured: readonly ProviderPreset[];
  onChange: (choice: Choice) => void;
}) {
  const { t } = useTranslation("onboarding");
  const label = useChoiceLabel();
  const group = (heading: string, presets: readonly Choice[]) => (
    <Command.Group heading={heading}>
      {presets.map((preset) => (
        <Item
          key={preset}
          preset={preset}
          label={label(preset)}
          selected={value === preset}
          configured={configured.includes(preset)}
          onSelect={() => onChange(preset)}
        />
      ))}
    </Command.Group>
  );
  return (
    <Command
      label={t("providers.legend")}
      {...(value && { defaultValue: value })}
      className="m-ppick"
    >
      <Command.Input placeholder={t("providers.search")} />
      <Command.List>
        <Command.Empty>{t("providers.noMatch")}</Command.Empty>
        {group(t("providers.free"), free)}
        {group(t("providers.subscriptions"), subscriptions)}
        {group(t("providers.apiKeys"), apiKeys)}
      </Command.List>
    </Command>
  );
}
