import {
  type CardAssignee,
  defaultGoalTurns,
  type OrgGroup,
  type SidebarMember,
} from "@felis/shared";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import { PlusIcon } from "../ui/plus-icon.tsx";
import { Select, type SelectOption } from "../ui/select.tsx";

export type GoalForm = {
  title: string;
  objective: string;
  criteria: { key: string; text: string }[];
  maxTurns: number;
  /** `member:<id>` or `group:<id>`; empty when nobody is chosen. */
  inCharge: string;
};

let keys = 0;
export const criterion = (text = "") => ({ key: `c${++keys}`, text });

export const turnChoices = [10, defaultGoalTurns, 100];

export function assigneeOf(inCharge: string): CardAssignee | undefined {
  const [kind, id] = inCharge.split(":");
  if (!id) return undefined;
  return kind === "group"
    ? { kind: "group", groupId: id }
    : { kind: "member", memberId: id };
}

/** Who may take a goal: every working agent, and the groups with a chief. */
export function inChargeOptions(
  members: readonly SidebarMember[],
  groups: readonly OrgGroup[],
): SelectOption[] {
  const named = (id: string | null) => members.find((one) => one.id === id);
  return [
    ...groups.flatMap((group) => {
      const chief = named(group.chiefMemberId);
      return chief
        ? [
            {
              id: `group:${group.id}`,
              label: group.name,
              hint: chief.displayName,
              icon: <MemberAvatar member={chief} size={22} />,
            },
          ]
        : [];
    }),
    ...members
      .filter((one) => one.kind === "agent" && !one.nascent)
      .map((one) => ({
        id: `member:${one.id}`,
        label: one.displayName,
        icon: <MemberAvatar member={one} size={22} />,
      })),
  ];
}

/** What the form sends, or undefined while something is missing. */
export function goalBody(form: GoalForm) {
  const criteria = form.criteria.map((one) => one.text.trim()).filter(Boolean);
  const assignee = assigneeOf(form.inCharge);
  const title = form.title.trim();
  const objective = form.objective.trim();
  const turns = Number.isInteger(form.maxTurns) && form.maxTurns >= 1;
  if (!title || !objective || criteria.length === 0 || !assignee || !turns) {
    return undefined;
  }
  return {
    title,
    objective,
    criteria,
    assignee,
    maxTurns: Math.min(form.maxTurns, 500),
  };
}

function CriteriaFields({
  list,
  onChange,
}: {
  list: GoalForm["criteria"];
  onChange: (list: GoalForm["criteria"]) => void;
}) {
  const { t } = useTranslation("goals");
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="label mb-1.5">{t("reachedWhen")}</legend>
      {list.map((one, index) => (
        <div key={one.key} className="flex items-center gap-1.5">
          <input
            className="input min-w-0 flex-1"
            aria-label={t("form.criterion", { number: index + 1 })}
            value={one.text}
            maxLength={300}
            onChange={(event) =>
              onChange(
                list.map((entry) =>
                  entry.key === one.key
                    ? { ...entry, text: event.target.value }
                    : entry,
                ),
              )
            }
          />
          <button
            type="button"
            className="icon-btn flex-none"
            aria-label={t("form.removeCriterion", { number: index + 1 })}
            disabled={list.length === 1}
            onClick={() =>
              onChange(list.filter((entry) => entry.key !== one.key))
            }
          >
            <CloseIcon />
          </button>
        </div>
      ))}
      {list.length < 8 ? (
        <button
          type="button"
          className="btn btn-sm btn-ghost self-start"
          onClick={() => onChange([...list, criterion()])}
        >
          <PlusIcon />
          {t("form.addCriterion")}
        </button>
      ) : null}
    </fieldset>
  );
}

/** Title, objective, criteria, who takes it and for how many turns. */
export function GoalFields({
  form,
  options,
  onChange,
}: {
  form: GoalForm;
  options: readonly SelectOption[];
  onChange: (patch: Partial<GoalForm>) => void;
}) {
  const { t } = useTranslation("goals");
  const ids = useId();
  return (
    <>
      <div className="field">
        <label className="label" htmlFor={`${ids}-title`}>
          {t("form.title")}
        </label>
        <input
          id={`${ids}-title`}
          className="input"
          value={form.title}
          maxLength={200}
          onChange={(event) => onChange({ title: event.target.value })}
        />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${ids}-objective`}>
          {t("objective")}
        </label>
        <textarea
          id={`${ids}-objective`}
          className="textarea"
          rows={3}
          value={form.objective}
          maxLength={4000}
          onChange={(event) => onChange({ objective: event.target.value })}
        />
      </div>
      <CriteriaFields
        list={form.criteria}
        onChange={(criteria) => onChange({ criteria })}
      />
      <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
        <div className="field">
          <span className="label">{t("givenTo")}</span>
          <Select
            label={t("givenTo")}
            placeholder={t("form.choose")}
            value={form.inCharge}
            options={options}
            onChange={(inCharge) => onChange({ inCharge })}
          />
        </div>
        <div className="field">
          <label className="label" htmlFor={`${ids}-turns`}>
            {t("maxTurns")}
          </label>
          <input
            id={`${ids}-turns`}
            type="number"
            min={1}
            max={500}
            className="input num"
            value={Number.isNaN(form.maxTurns) ? "" : form.maxTurns}
            onChange={(event) =>
              onChange({ maxTurns: event.target.valueAsNumber })
            }
          />
        </div>
      </div>
    </>
  );
}
