import {
  type Effort,
  effortSchema,
  type FixedEffort,
  fixedEffortSchema,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Row } from "../kit/row.tsx";
import { Select, type SelectOption } from "../ui/select.tsx";

const levels = fixedEffortSchema.options;

/** Four bars, as many lit as the level is high. */
function Bars({ lit }: { lit: number }) {
  return (
    <span aria-hidden="true" className="flex h-3.5 items-end gap-px">
      {[1, 2, 3, 4].map((bar) => (
        <span
          key={bar}
          style={{ height: `${bar * 25}%` }}
          className={`w-[3px] rounded-[1px] ${bar <= lit ? "bg-accent" : "bg-line-2"}`}
        />
      ))}
    </span>
  );
}

type EffortProps = {
  effort: Effort | "";
  effortMax: FixedEffort;
  onChange: (patch: { effort?: Effort | ""; effortMax?: FixedEffort }) => void;
};

/** The level, then its cap when the model chooses by itself. */
function useFields({ effort, effortMax, onChange }: EffortProps) {
  const { t } = useTranslation("agents");
  const options: SelectOption[] = [
    { id: "", label: t("effort.default"), icon: <Bars lit={0} /> },
    { id: "auto", label: t("effort.auto"), icon: <Bars lit={2} /> },
    ...levels.map((value, index) => ({
      id: value,
      label: t(`effort.levels.${value}`),
      icon: <Bars lit={index + 1} />,
    })),
  ];
  const level = {
    label: t("effort.label"),
    placeholder: t("effort.default"),
    value: effort,
    options,
    onChange: (id: string) =>
      onChange({ effort: effortSchema.safeParse(id).data ?? "" }),
  };
  const cap = {
    label: t("effort.max"),
    placeholder: t("effort.max"),
    value: effortMax,
    options: options.slice(2),
    onChange: (id: string) =>
      onChange({ effortMax: fixedEffortSchema.parse(id) }),
  };
  return effort === "auto" ? [level, cap] : [level];
}

/** How hard the model thinks: its default, a fixed level, or auto up to a cap. */
export function EffortPicker(props: EffortProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {useFields(props).map((field) => (
        <Select key={field.label} {...field} />
      ))}
    </div>
  );
}

/** The same choices, as lines of a settings page. */
export function EffortRows(props: EffortProps) {
  return useFields(props).map((field) => (
    <Row
      key={field.label}
      title={field.label}
      aside={<Select className="m-stsel" {...field} />}
    />
  ));
}
