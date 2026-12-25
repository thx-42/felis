import { type ReactElement, type ReactNode, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import { type Named, WithFaces } from "../shell/with-faces.tsx";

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

/** A name in bold, with its face. */
function Strong({
  members,
  children,
}: {
  members: readonly Named[];
  /** Set by the translated sentence. */
  children?: ReactNode;
}) {
  return (
    <b>
      <WithFaces members={members}>{children}</WithFaces>
    </b>
  );
}

/** A sentence whose coloured words are what may be changed: press one. */
export function Phrase({
  i18nKey,
  words,
  values = {},
  members = [],
  disabled,
}: {
  /** A key of the `manage` catalogue with one tag per word. */
  i18nKey: "phrase.main" | "phrase.more" | "phrase.decide" | "phrase.chief";
  words: readonly PhraseWord[];
  values?: Record<string, string>;
  /** Those the sentence may name: each wears its face. */
  members?: readonly Named[];
  disabled: boolean;
}) {
  const { t } = useTranslation("manage");
  const [open, setOpen] = useState<string>();
  const opened = words.find((one) => one.key === open);
  const texts: Record<string, string> = { ...values };
  const components: Record<string, ReactElement> = {
    b: <Strong members={members} />,
  };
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
