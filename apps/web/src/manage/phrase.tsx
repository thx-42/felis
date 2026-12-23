import { type ReactElement, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";

/** Green alone, amber after a yes, red never. */
export const answerHue = { y: 140, a: 75, n: 20 } as const;

export type PhraseWord = {
  key: string;
  /** What the word is about, over its choices. */
  label: string;
  value: string;
  choices: readonly { id: string; label: string; hue: number }[];
  onPick: (value: string) => void;
};

/** A sentence whose coloured words are what may be changed: press one. */
export function Phrase({
  i18nKey,
  words,
  values = {},
  disabled,
}: {
  /** A key of the `manage` catalogue with one tag per word. */
  i18nKey: "phrase.main" | "phrase.more" | "phrase.decide" | "phrase.chief";
  words: readonly PhraseWord[];
  values?: Record<string, string>;
  disabled: boolean;
}) {
  const { t } = useTranslation("manage");
  const [open, setOpen] = useState<string>();
  const opened = words.find((one) => one.key === open);
  const texts: Record<string, string> = { ...values };
  const components: Record<string, ReactElement> = { b: <b /> };
  for (const word of words) {
    const now = word.choices.find((one) => one.id === word.value);
    texts[word.key] = now?.label ?? "";
    components[word.key] = (
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open === word.key}
        aria-label={`${word.label} : ${now?.label ?? ""}`}
        className={cn("m-wd", open === word.key && "m-on")}
        style={skin({ h: now?.hue })}
        onClick={() => setOpen(open === word.key ? undefined : word.key)}
      />
    );
  }
  return (
    <>
      <p className="m-phr m-rp">
        <Trans t={t} i18nKey={i18nKey} values={texts} components={components} />
      </p>
      {opened ? (
        <fieldset
          className="m-rwb m-0"
          aria-label={opened.label}
          disabled={disabled}
        >
          <b>{opened.label}</b>
          <span className="m-chs">
            {opened.choices.map((choice) => (
              <button
                key={choice.id}
                type="button"
                aria-pressed={choice.id === opened.value}
                className={cn(choice.id === opened.value && "m-on")}
                onClick={() => {
                  setOpen(undefined);
                  opened.onPick(choice.id);
                }}
              >
                {choice.label}
              </button>
            ))}
          </span>
        </fieldset>
      ) : null}
    </>
  );
}
