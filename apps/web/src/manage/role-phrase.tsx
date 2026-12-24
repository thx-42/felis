import {
  type ChiefMay,
  chiefPowers,
  type ForThem,
  type Role,
  type UpdateRole,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { answerHue, Phrase, type PhraseWord } from "./phrase.tsx";
import type { People } from "./queries.ts";
import type { T } from "./refusal.ts";

type Key = keyof ForThem;
type Props = {
  role: Role;
  disabled: boolean;
  onChange: (change: UpdateRole) => void;
};

/** What the sentence says first; the rest opens below it. */
const main = [
  "talk",
  "docScope",
  "calendar",
  "mailsend",
  "pay",
  "computer",
] as const satisfies readonly Key[];
const more = [
  "others",
  "create",
  "receive",
  "send",
  "delete",
  "mailread",
  "remind",
  "web",
  "vault",
  "manage",
] as const satisfies readonly Key[];

function choicesFor(t: T, key: Key): PhraseWord["choices"] {
  const answer = (id: keyof typeof answerHue) => ({
    id,
    label: t(`forThem.answer.${id}`),
    hue: answerHue[id],
  });
  if (key === "docScope") {
    return (["all", "mine"] as const).map((id) => ({
      id,
      label: t(`forThem.scope.${id}`),
      hue: id === "all" ? 140 : 75,
    }));
  }
  if (key === "decide") {
    return (["first", "all"] as const).map((id) => ({
      id,
      label: t(`forThem.decide.${id}`),
      hue: 200,
    }));
  }
  if (key === "talk") return [answer("y"), answer("n")];
  // Paying is never a plain yes.
  if (key === "pay") return [answer("a"), answer("n")];
  return [answer("y"), answer("a"), answer("n")];
}

function useWords({ role, onChange }: Props) {
  const { t } = useTranslation("manage");
  return (keys: readonly Key[]): PhraseWord[] =>
    keys.map((key) => ({
      key,
      label: key === "decide" ? t("forThem.decide.label") : t(`forThem.${key}`),
      value: role.forThem[key],
      choices: choicesFor(t, key),
      onPick: (value) =>
        onChange({ forThem: { [key]: value } as Partial<ForThem> }),
    }));
}

/** What the agents may do for the members of a role, as a sentence (D-297). */
export function RoleForThem(props: Props) {
  const { t } = useTranslation("manage");
  const [all, setAll] = useState(false);
  const words = useWords(props);
  const { disabled } = props;
  return (
    <>
      <Phrase i18nKey="phrase.main" words={words(main)} disabled={disabled} />
      {all ? (
        <>
          <Phrase
            i18nKey="phrase.more"
            words={words(more)}
            disabled={disabled}
          />
          <Phrase
            i18nKey="phrase.decide"
            words={words(["decide"])}
            disabled={disabled}
          />
        </>
      ) : null}
      <p className="m-hint2">
        {t("phrase.hint")}{" "}
        <button
          type="button"
          className="m-lnk"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {t(all ? "phrase.less" : "phrase.all")}
        </button>
      </p>
    </>
  );
}

const powers = ["create", "update", "delete"] as const;
const powerHue = { alone: 140, ask: 75, no: 20 } as const;

/** What the chief does to its team's agents: alone, with a yes, or never. */
export function ChiefPhrase({
  people,
  role,
  disabled,
  onChange,
}: Props & { people: People }) {
  const { t } = useTranslation("manage");
  return (
    <>
      <Phrase
        i18nKey="phrase.chief"
        disabled={disabled}
        values={{ name: people.nameOf(role.chiefMemberId) }}
        members={people.members}
        words={powers.map((power) => ({
          key: power,
          label: t(`chief.${power}`),
          value: role.chiefMay[power],
          choices: chiefPowers.map((id) => ({
            id,
            label: t(`chief.power.${id}`),
            hue: powerHue[id],
          })),
          onPick: (value) =>
            onChange({ chiefMay: { [power]: value } as Partial<ChiefMay> }),
        }))}
      />
      <p className="m-hint2">{t("chief.others")}</p>
    </>
  );
}
