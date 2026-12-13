import { apiKeyPresetSchema, type ProviderPreset } from "@felis/shared";
import { Command } from "cmdk";
import { useTranslation } from "react-i18next";
import { BrandLogo } from "../models/brand-logo.tsx";
import { providerBrand } from "../models/provider-brand.ts";

const subscriptions = ["chatgpt", "claude"] as const;

/** Every provider one can think with; a new API joins by joining the enum. */
const apiKeys = apiKeyPresetSchema.options.filter(
  (preset) => preset !== "elevenlabs",
);

export type Choice = (typeof subscriptions)[number] | (typeof apiKeys)[number];

const groupClass =
  "[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-ink-3";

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
      className="flex cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm data-[selected=true]:bg-raised aria-[current=true]:bg-hover aria-[current=true]:font-semibold"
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

export function ProviderPicker({
  value,
  configured,
  onChange,
}: {
  value: Choice;
  /** Presets already added, ticked in the list. */
  configured: readonly ProviderPreset[];
  onChange: (choice: Choice) => void;
}) {
  const { t } = useTranslation("onboarding");
  const label = (preset: Choice) =>
    preset === "chatgpt" || preset === "claude"
      ? t(`providers.subscription.${preset}`)
      : t(`providers.preset.${preset}.label`);
  const group = (heading: string, presets: readonly Choice[]) => (
    <Command.Group heading={heading} className={groupClass}>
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
      defaultValue={value}
      className="overflow-hidden rounded-md border border-line bg-panel"
    >
      <Command.Input
        placeholder={t("providers.search")}
        className="w-full border-b border-line bg-transparent px-3.5 py-2.5 text-sm outline-none"
      />
      <Command.List className="max-h-52 overflow-y-auto p-1">
        <Command.Empty className="t3 px-2.5 py-3 text-sm">
          {t("providers.noMatch")}
        </Command.Empty>
        {group(t("providers.subscriptions"), subscriptions)}
        {group(t("providers.apiKeys"), apiKeys)}
      </Command.List>
    </Command>
  );
}
