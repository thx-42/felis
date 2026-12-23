import { useId } from "react";
import { useTranslation } from "react-i18next";
import { IconButton } from "../kit/bits.tsx";
import { criterion, type GoalForm } from "./goal-form.ts";
import type { InChargeOption } from "./goal-people.tsx";
import { GoalPhrase } from "./goal-phrase.tsx";

type List = GoalForm["criteria"];
/** Criteria written by the agent's model. */
type Suggest = { pending: boolean; disabled: boolean; run: () => void };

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
      <input
        className="m-gin"
        aria-label={t("form.criterion", { number })}
        value={text}
        maxLength={300}
        onChange={(event) => onText(event.target.value)}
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
      <div className="m-flx mb-1.5">
        <b className="m-gr font-semibold" aria-hidden="true">
          {t("reachedWhen")}
        </b>
        {suggest ? (
          <button
            type="button"
            className="m-bt m-sm"
            disabled={suggest.disabled || suggest.pending}
            onClick={suggest.run}
          >
            {t(suggest.pending ? "form.suggesting" : "form.suggest")}
          </button>
        ) : null}
      </div>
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
                  entry.key === one.key ? { ...entry, text } : entry,
                ),
              )
            }
            onRemove={() =>
              onChange(list.filter((entry) => entry.key !== one.key))
            }
          />
        ))}
        {list.length < 8 ? (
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
  suggest,
  onChange,
}: {
  form: GoalForm;
  options: readonly InChargeOption[];
  /** Shows its title too: a new goal takes it from the objective. */
  titled?: boolean;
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
          {t("form.wantedLabel")}
        </label>
        <textarea
          id={`${ids}-objective`}
          className="m-fld m-gta"
          placeholder={t("form.example")}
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
