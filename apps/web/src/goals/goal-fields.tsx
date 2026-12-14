import {
  type CardAssignee,
  defaultGoalTurns,
  type OrgGroup,
  type SidebarMember,
} from "@felis/shared";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { stillHere } from "../app-views/present.ts";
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
    ...stillHere(members)
      .filter((one) => one.kind === "agent" && !one.nascent)
      .map((one) => ({
        id: `member:${one.id}`,
        label: one.displayName,
        icon: <MemberAvatar member={one} size={22} />,
      })),
  ];
}

/** The first line of what is wanted, cut at a word when it is long. */
export function titleFrom(objective: string): string {
  const [line = ""] = objective.trim().split("\n");
  if (line.length <= 80) return line.trim();
  const cut = line.slice(0, 79);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40)).trim()}…`;
}

/** What the form sends, or undefined while something is missing. */
export function goalBody(form: GoalForm) {
  const criteria = form.criteria.map((one) => one.text.trim()).filter(Boolean);
  const assignee = assigneeOf(form.inCharge);
  const objective = form.objective.trim();
  const title = form.title.trim() || titleFrom(objective);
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

const option =
  "btn btn-sm aria-pressed:border-accent aria-pressed:bg-hover aria-pressed:text-ink";

/** Past this many, a menu is quicker to read than buttons. */
const shownOptions = 6;

function InCharge({
  value,
  options,
  onChange,
}: {
  value: string;
  options: readonly SelectOption[];
  onChange: (inCharge: string) => void;
}) {
  const { t } = useTranslation("goals");
  if (options.length > shownOptions) {
    return (
      <div className="field">
        <span className="label">{t("givenTo")}</span>
        <Select
          label={t("givenTo")}
          placeholder={t("form.choose")}
          value={value}
          options={options}
          onChange={onChange}
        />
      </div>
    );
  }
  return (
    <fieldset>
      <legend className="label mb-1.5">{t("givenTo")}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((one) => (
          <button
            key={one.id}
            type="button"
            className={`${option} h-9`}
            aria-pressed={value === one.id}
            onClick={() => onChange(one.id)}
          >
            {one.icon}
            {one.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function MaxTurns({
  value,
  onChange,
}: {
  value: number;
  onChange: (maxTurns: number) => void;
}) {
  const { t } = useTranslation("goals");
  const choices = [...new Set([...turnChoices, value])].sort(
    (left, right) => left - right,
  );
  return (
    <fieldset>
      <legend className="label mb-1.5">{t("maxTurns")}</legend>
      <div className="flex gap-1.5">
        {choices.map((turns) => (
          <button
            key={turns}
            type="button"
            className={`${option} num h-9`}
            aria-pressed={value === turns}
            onClick={() => onChange(turns)}
          >
            {turns}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** What is wanted and by whom on the left, when it is reached on the right. */
export function GoalFields({
  form,
  options,
  titled = false,
  onChange,
}: {
  form: GoalForm;
  options: readonly SelectOption[];
  /** Shows its title too: a new goal takes it from the objective. */
  titled?: boolean;
  onChange: (patch: Partial<GoalForm>) => void;
}) {
  const { t } = useTranslation("goals");
  const ids = useId();
  return (
    <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4">
        {titled ? (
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
        ) : null}
        <div className="field">
          <label className="label" htmlFor={`${ids}-objective`}>
            {t(titled ? "objective" : "form.wanted")}
          </label>
          <textarea
            id={`${ids}-objective`}
            className="textarea"
            rows={5}
            value={form.objective}
            maxLength={4000}
            onChange={(event) => onChange({ objective: event.target.value })}
          />
        </div>
        <InCharge
          value={form.inCharge}
          options={options}
          onChange={(inCharge) => onChange({ inCharge })}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <CriteriaFields
          list={form.criteria}
          onChange={(criteria) => onChange({ criteria })}
        />
        <MaxTurns
          value={form.maxTurns}
          onChange={(maxTurns) => onChange({ maxTurns })}
        />
      </div>
    </div>
  );
}
