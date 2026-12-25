import type { SidebarMember } from "@felis/shared";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { IconButton } from "../kit/bits.tsx";
import { Face } from "../shell/faces.tsx";
import { criterion, type GoalForm, mostCriteria } from "./goal-form.ts";
import type { InChargeOption } from "./goal-people.tsx";
import { GoalPhrase } from "./goal-phrase.tsx";

type List = GoalForm["criteria"];
/** Criteria written by the agent's model. */
type Suggest = {
  pending: boolean;
  disabled: boolean;
  /** Who writes them. */
  member: SidebarMember | undefined;
  run: () => void;
};

function CriterionRow({
  number,
  text,
  alone,
  onText,
  onRemove,
}: {
  number: number;
  text: string;
  alone: boolean;
  onText: (text: string) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation("goals");
  return (
    <div className="m-row">
      <span className="m-tag">{number}</span>
      <textarea
        className="m-gin m-gcrt"
        rows={1}
        placeholder={t("form.criterion", { number })}
        aria-label={t("form.criterion", { number })}
        value={text}
        maxLength={300}
        onChange={(event) => onText(event.target.value.replace(/\n/g, " "))}
      />
      {alone ? null : (
        <IconButton
          name="x"
          label={t("form.removeCriterion", { number })}
          onClick={onRemove}
        />
      )}
    </div>
  );
}

/** The agent offers to write them, then says which are its own. */
function SuggestLine({
  suggest,
  member,
  written,
}: {
  suggest: Suggest;
  member: SidebarMember;
  written: boolean;
}) {
  const { t } = useTranslation("goals");
  const name = member.displayName;
  const state = suggest.pending ? "pending" : written ? "written" : "offer";
  return (
    <div className="m-flx m-gsg">
      <Face
        size={34}
        who={{ ...member, name }}
        mood={suggest.pending ? "focused" : undefined}
      />
      <p className="m-gr" aria-live="polite">
        {t(`form.draft.${state}`, { name })}
      </p>
      <button
        type="button"
        className="m-bt m-sm"
        disabled={suggest.disabled || suggest.pending}
        onClick={suggest.run}
      >
        {t(written ? "form.draft.again" : "form.draft.run")}
      </button>
    </div>
  );
}

function CriteriaFields({
  list,
  suggest,
  onChange,
}: {
  list: List;
  suggest: Suggest | undefined;
  onChange: (list: List) => void;
}) {
  const { t } = useTranslation("goals");
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="sr-only">{t("reachedWhen")}</legend>
      <div className="m-flx mb-[5px]">
        <b className="m-gr font-semibold" aria-hidden="true">
          {t("reachedWhen")}
        </b>
      </div>
      {suggest?.member ? (
        <SuggestLine
          suggest={suggest}
          member={suggest.member}
          written={list.some((one) => one.drafted)}
        />
      ) : null}
      <div className="m-box">
        {list.map((one, index) => (
          <CriterionRow
            key={one.key}
            number={index + 1}
            text={one.text}
            alone={list.length === 1}
            onText={(text) =>
              onChange(
                list.map((entry) =>
                  entry.key === one.key ? { key: entry.key, text } : entry,
                ),
              )
            }
            onRemove={() =>
              onChange(list.filter((entry) => entry.key !== one.key))
            }
          />
        ))}
        {list.length < mostCriteria ? (
          <button
            type="button"
            className="m-row"
            onClick={() => onChange([...list, criterion()])}
          >
            <span className="m-tx text-accent">{t("form.addCriterion")}</span>
          </button>
        ) : null}
      </div>
    </fieldset>
  );
}

/** What is wanted, by whom and for how long as a sentence, and when it is reached. */
export function GoalFields({
  form,
  options,
  titled = false,
  follows = false,
  suggest,
  onChange,
}: {
  form: GoalForm;
  options: readonly InChargeOption[];
  /** Shows its title too: a new goal takes it from the objective. */
  titled?: boolean;
  /** It goes on from a result: what comes next is what is asked. */
  follows?: boolean;
  suggest?: Suggest;
  onChange: (patch: Partial<GoalForm>) => void;
}) {
  const { t } = useTranslation("goals");
  const ids = useId();
  return (
    <>
      {titled ? (
        <div>
          <label className="m-lb" htmlFor={`${ids}-title`}>
            {t("form.title")}
          </label>
          <input
            id={`${ids}-title`}
            className="m-fld"
            value={form.title}
            maxLength={200}
            onChange={(event) => onChange({ title: event.target.value })}
          />
        </div>
      ) : null}
      <div>
        <label className="m-lb" htmlFor={`${ids}-objective`}>
          {t(follows ? "follow.wanted" : "form.wantedLabel")}
        </label>
        <textarea
          id={`${ids}-objective`}
          className="m-fld m-gta"
          placeholder={t(follows ? "follow.example" : "form.example")}
          value={form.objective}
          maxLength={4000}
          onChange={(event) => onChange({ objective: event.target.value })}
        />
        <GoalPhrase
          inCharge={form.inCharge}
          maxTurns={form.maxTurns}
          effort={form.effort}
          options={options}
          onChange={onChange}
        />
      </div>
      <CriteriaFields
        list={form.criteria}
        suggest={suggest}
        onChange={(criteria) => onChange({ criteria })}
      />
    </>
  );
}
