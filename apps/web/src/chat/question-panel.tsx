import type {
  AgentAppearance,
  ChoicesCard,
  Mentions,
  SidebarMember,
} from "@felis/shared";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { cn } from "../lib/cn.ts";
import { isComposing } from "../lib/composing.ts";
import { OwnCat } from "./cat-answer.tsx";
import { mentionsOf } from "./use-draft.ts";

function toggled(picked: string[], option: string, multiple: boolean) {
  if (picked.includes(option)) return picked.filter((item) => item !== option);
  return multiple ? [...picked, option] : [option];
}

type OptionsProps = {
  card: ChoicesCard;
  asker: SidebarMember | undefined;
  picked: string[];
  onPick: (picked: string[]) => void;
  /** Answers at once: one press is enough when a single answer is wanted. */
  onAnswer: (option: string) => void;
};

/** The answers, each with a line saying what it means. */
function DescribedOptions({ card, picked, onPick, onAnswer }: OptionsProps) {
  return card.options.map((option, index) => {
    const detail = card.details?.[index];
    const on = picked.includes(option);
    return (
      <button
        key={option}
        type="button"
        className={cn("m-opt", on && "m-on")}
        {...(card.multiple ? { role: "checkbox", "aria-checked": on } : {})}
        onClick={() =>
          card.multiple
            ? onPick(toggled(picked, option, true))
            : onAnswer(option)
        }
      >
        <i aria-hidden="true">{on ? "✓" : index + 1}</i>
        <span>
          {option}
          {detail ? <small>{detail}</small> : null}
        </span>
      </button>
    );
  });
}

/** The answers on offer; each drawn as a cat when the question is about looks. */
function Options(props: OptionsProps) {
  const { card, asker, onAnswer } = props;
  const appearance = asker?.appearance;
  if (card.looks === undefined || !asker || !appearance) {
    return (
      <fieldset className="m-opts">
        <legend className="sr-only">{card.question}</legend>
        <DescribedOptions {...props} />
      </fieldset>
    );
  }
  return (
    <fieldset className="m-opts m-looks">
      <legend className="sr-only">{card.question}</legend>
      {card.options.map((option, index) => (
        <button
          key={option}
          type="button"
          className="m-opt"
          onClick={() => onAnswer(option)}
        >
          <CatAvatar
            seed={asker.handle}
            kind="agent"
            appearance={
              { ...appearance, ...card.looks?.[index] } as AgentAppearance
            }
            size={64}
            still
          />
          {option}
        </button>
      ))}
    </fieldset>
  );
}

/** Escape passes the open question, unless a dialog took the key. */
function useEscape(onSkip: (() => Promise<void>) | undefined) {
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        isComposing(event)
      )
        return;
      if (document.querySelector("dialog[open]")) return;
      void onSkip?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSkip]);
}

/**
 * The agent's question on top of the field that answers it: its title, the
 * answers to tick, and a way to pass it.
 */
export function QuestionPanel({
  card,
  asker,
  picked,
  onPick,
  onSkip,
  onAnswer,
  send,
}: {
  card: ChoicesCard;
  /** The agent asking, as it looks now. */
  asker: SidebarMember | undefined;
  picked: string[];
  onPick: (picked: string[]) => void;
  onSkip: (() => Promise<void>) | undefined;
  /** Sends one answer, with what is already written. */
  onAnswer: (option: string) => Promise<void>;
  send: (
    bodyMd: string,
    mentions: Mentions,
    look: AgentAppearance,
  ) => Promise<void>;
}) {
  const { t } = useTranslation("chat");
  useEscape(onSkip);
  const aboutLooks = card.looks !== undefined;
  const answer = (option: string) => {
    onPick([]);
    void onAnswer(option);
  };
  return (
    <div className="m-qst">
      {card.options.length === 0 ? null : (
        <Options
          card={card}
          asker={asker}
          picked={picked}
          onPick={onPick}
          onAnswer={answer}
        />
      )}
      {aboutLooks && asker?.appearance ? (
        <OwnCat
          seed={asker.handle}
          from={asker.appearance}
          onChoose={(look) =>
            void send(t("question.myCat"), mentionsOf("", [], []), look)
          }
        />
      ) : null}
      {onSkip === undefined ? null : (
        <button
          type="button"
          className="m-skp"
          aria-label={t("composer.skip")}
          title={t("composer.skipTitle")}
          onClick={() => void onSkip()}
        >
          {t("question.skip")}
        </button>
      )}
    </div>
  );
}
