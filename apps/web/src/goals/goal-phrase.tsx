import { type FixedEffort, fixedEfforts } from "@felis/shared";
import { type ReactNode, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import { type Named, WithFaces } from "../shell/with-faces.tsx";
import { turnChoices } from "./goal-form.ts";
import type { InChargeOption } from "./goal-people.tsx";

type Word = "who" | "turns" | "effort";

function Choices({ children }: { children: ReactNode }) {
  return (
    <div className="m-rwb">
      <span className="m-chs">{children}</span>
    </div>
  );
}

function Choice({
  on,
  onPick,
  children,
}: {
  on: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={cn(on && "m-on")}
      onClick={onPick}
    >
      {children}
    </button>
  );
}

/** A word of the sentence that opens its choices. */
function WordButton({
  open,
  hue,
  faces,
  onClick,
  children,
}: {
  open: boolean;
  hue: number;
  faces: readonly Named[];
  onClick: () => void;
  /** Set by the translated sentence. */
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      className={cn("m-wd", open && "m-on")}
      style={skin({ h: hue })}
      onClick={onClick}
    >
      <WithFaces members={faces}>{children}</WithFaces>
    </button>
  );
}

/** « Luna works on it for 40 turns at most »: a press on a word changes it. */
export function GoalPhrase({
  inCharge,
  maxTurns,
  effort,
  options,
  onChange,
}: {
  inCharge: string;
  maxTurns: number;
  effort: FixedEffort | null;
  options: readonly InChargeOption[];
  onChange: (patch: {
    inCharge?: string;
    maxTurns?: number;
    effort?: FixedEffort | null;
  }) => void;
}) {
  const { t } = useTranslation("goals");
  const [open, setOpen] = useState<Word>();
  const chosen = options.find((one) => one.id === inCharge);
  const word = (name: Word, hue: number, faces: readonly Named[] = []) => (
    <WordButton
      open={open === name}
      hue={hue}
      faces={faces}
      onClick={() => setOpen(open === name ? undefined : name)}
    />
  );
  const change = (patch: Parameters<typeof onChange>[0]) => {
    onChange(patch);
    setOpen(undefined);
  };
  const turns = [...new Set([...turnChoices, maxTurns])].sort(
    (left, right) => left - right,
  );
  return (
    <div>
      <p className="m-phr m-gph">
        <Trans
          t={t}
          i18nKey="form.phrase"
          count={maxTurns}
          values={{
            who: chosen?.label ?? t("form.someone"),
            effort: t(`form.efforts.${effort ?? "usual"}`),
          }}
          components={{
            who: word(
              "who",
              chosen?.hue ?? 75,
              chosen && [{ ...chosen.face, displayName: chosen.label }],
            ),
            turns: word("turns", 200),
            effort: word("effort", 75),
          }}
        />
      </p>
      {open === "who" ? (
        <Choices>
          {options.map(({ id, label, face }) => (
            <Choice
              key={id}
              on={id === inCharge}
              onPick={() => change({ inCharge: id })}
            >
              <WithFaces members={[{ ...face, displayName: label }]}>
                {label}
              </WithFaces>
            </Choice>
          ))}
        </Choices>
      ) : null}
      {open === "turns" ? (
        <Choices>
          {turns.map((one) => (
            <Choice
              key={one}
              on={one === maxTurns}
              onPick={() => change({ maxTurns: one })}
            >
              {one}
            </Choice>
          ))}
        </Choices>
      ) : null}
      {open === "effort" ? (
        <Choices>
          {([null, ...fixedEfforts] as const).map((one) => (
            <Choice
              key={one ?? "usual"}
              on={one === effort}
              onPick={() => change({ effort: one })}
            >
              <span className="capitalize">
                {t(`form.efforts.${one ?? "usual"}`)}
              </span>
            </Choice>
          ))}
        </Choices>
      ) : null}
    </div>
  );
}
