import {
  type ForThem,
  forThemGroups,
  type Role,
  type UpdateRole,
} from "@felis/shared";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { GroupHead, SetCard } from "../settings/kit.tsx";
import { lineClass } from "./parts.tsx";
import type { People } from "./queries.ts";

type Props = {
  people: People;
  role: Role;
  disabled: boolean;
  onChange: (change: UpdateRole) => void;
};

type Value = ForThem[keyof ForThem];

type Choice = {
  id: Value;
  label: string;
  tone?: "ok" | "warn";
};

function choicesFor(key: keyof ForThem, t: TFunction<"manage">): Choice[] {
  const yes: Choice = {
    id: "y",
    label: t("forThem.answer.yes"),
    tone: "ok",
  };
  const ask: Choice = {
    id: "a",
    label: t("forThem.answer.ask"),
    tone: "warn",
  };
  const no: Choice = { id: "n", label: t("forThem.answer.no") };
  if (key === "docScope") {
    return [
      { id: "all", label: t("forThem.scope.all"), tone: "ok" },
      { id: "mine", label: t("forThem.scope.mine") },
    ];
  }
  if (key === "talk") return [yes, no];
  if (key === "pay") return [ask, no];
  return [yes, ask, no];
}

function updateForThem(key: keyof ForThem, value: Value): UpdateRole {
  return { forThem: { [key]: value } as Partial<ForThem> };
}

function ForThemLine({
  label,
  value,
  choices,
  disabled,
  onPick,
}: {
  label: string;
  value: Value;
  choices: readonly Choice[];
  disabled: boolean;
  onPick: (value: Value) => void;
}) {
  return (
    <div className={lineClass}>
      <span className="min-w-0 flex-1 text-sm font-medium">{label}</span>
      <fieldset className="seg flex-none" aria-label={label}>
        {choices.map((choice) => {
          const on = choice.id === value;
          return (
            <button
              key={choice.id}
              type="button"
              aria-pressed={on}
              disabled={disabled}
              className={cn(
                "disabled:cursor-default disabled:opacity-50",
                on && "on",
                on && choice.tone === "ok" && "text-ok",
                on && choice.tone === "warn" && "text-warn",
              )}
              onClick={() => onPick(choice.id)}
            >
              {choice.label}
            </button>
          );
        })}
      </fieldset>
    </div>
  );
}

/** What the agents may do for the members of a role. */
export function RoleForThem({ role, disabled, onChange }: Props) {
  const { t } = useTranslation("manage");
  return (
    <section className="flex flex-col">
      <GroupHead title={t("forThem.title")} />
      <p className="-mt-1 mb-2 text-[13px] text-ink-3">
        {t("forThem.askHint")}
      </p>
      <SetCard className="min-h-0 gap-0 divide-y divide-line p-1.5">
        {forThemGroups.map(([group, keys]) => (
          <div key={group} className="flex flex-col">
            <h3 className="px-3.5 pt-3.5 pb-1 text-[13px] font-medium text-ink-3">
              {t(`forThem.group.${group}`)}
            </h3>
            <div className="divide-y divide-line">
              {keys.map((key) => (
                <ForThemLine
                  key={key}
                  label={t(`forThem.${key}`)}
                  value={role.forThem[key]}
                  choices={choicesFor(key, t)}
                  disabled={disabled}
                  onPick={(value) => onChange(updateForThem(key, value))}
                />
              ))}
            </div>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3 px-3.5 py-3 text-sm text-ink-2">
          <label className="min-w-0 flex-1" htmlFor={`role-decide-${role.id}`}>
            {t("forThem.decide.label")}
          </label>
          <select
            id={`role-decide-${role.id}`}
            className="input min-h-9 flex-none"
            value={role.forThem.decide}
            disabled={disabled}
            onChange={(event) =>
              onChange({
                forThem: {
                  decide: event.target.value === "all" ? "all" : "first",
                },
              })
            }
          >
            <option value="first">{t("forThem.decide.first")}</option>
            <option value="all">{t("forThem.decide.all")}</option>
          </select>
        </div>
      </SetCard>
    </section>
  );
}
