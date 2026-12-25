import { customLimits, type ProjectResources } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Choice } from "./form-parts.tsx";
import {
  type ResourcesDraft,
  resourcesOf,
  sizeChoices,
  sizeFigures,
} from "./resources.ts";

/** « 2 CPU · 4 Go · 10 Go », or « 0,5 CPU · 256 Mo · 2 Go ». */
export function SizeText({ resources }: { resources: ProjectResources }) {
  const { t, i18n } = useTranslation("projects");
  const figures = sizeFigures(resources, i18n.language);
  return (
    <span className="m-mono m-code-size">
      {t("sizeLine", {
        cpus: figures.cpus,
        memory: t(`units.${figures.memoryUnit}`, { value: figures.memory }),
        disk: figures.disk,
      })}
    </span>
  );
}

const mebibyte = 1024 ** 2;
const gibibyte = 1024 ** 3;

function Figure({
  label,
  unit,
  value,
  min,
  max,
  step,
  disabled,
  onChange,
}: {
  label: string;
  unit: string;
  value: string;
  min: number;
  max: number;
  step: number;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="m-code-figure">
      <span>{label}</span>
      <input
        type="number"
        inputMode="decimal"
        aria-label={label}
        value={value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className={cn("m-fld m-mono m-code-num")}
      />
      <span>{unit}</span>
    </label>
  );
}

/** The size of an environment: three presets, or figures typed by hand. */
export function ResourcesField({
  value,
  onChange,
  disabled = false,
}: {
  value: ResourcesDraft;
  onChange: (patch: Partial<ResourcesDraft>) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation("projects");
  const resources = resourcesOf(value);
  return (
    <div className="m-code-res">
      <div className="m-row m-code-choice-row">
        <span className="m-tx">{t("form.size")}</span>
        <Choice
          values={sizeChoices}
          value={value.size}
          disabled={disabled}
          groupLabel={t("form.size")}
          label={(size) => t(`form.sizes.${size}`)}
          onChange={(size) => onChange({ size })}
        />
        {value.size !== "custom" && resources ? (
          <SizeText resources={resources} />
        ) : null}
      </div>
      {value.size === "custom" ? (
        <div className="m-code-custom">
          <Figure
            label={t("form.custom.cpus")}
            unit="CPU"
            value={value.cpus}
            min={customLimits.minCpus}
            max={customLimits.maxCpus}
            step={0.25}
            disabled={disabled}
            onChange={(cpus) => onChange({ cpus })}
          />
          <Figure
            label={t("form.custom.memory")}
            unit={t("units.mbShort")}
            value={value.memoryMb}
            min={customLimits.minMemoryBytes / mebibyte}
            max={customLimits.maxMemoryBytes / mebibyte}
            step={128}
            disabled={disabled}
            onChange={(memoryMb) => onChange({ memoryMb })}
          />
          <Figure
            label={t("form.custom.disk")}
            unit={t("units.gbShort")}
            value={value.diskGb}
            min={customLimits.minDiskBytes / gibibyte}
            max={customLimits.maxDiskBytes / gibibyte}
            step={1}
            disabled={disabled}
            onChange={(diskGb) => onChange({ diskGb })}
          />
          {resources ? null : (
            <span role="alert" className="m-code-err">
              {t("form.custom.invalid")}
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}
