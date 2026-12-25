import type { PersonCardDetail } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Pill } from "../kit/bits.tsx";

/** Open questions on a card, with how sure the agent was when one is stored. */
export function CardOpenQuestions({ card }: { card: PersonCardDetail }) {
  const { t } = useTranslation("people");
  const questions = card.questions ?? [];
  if (questions.length === 0) return null;
  return (
    <div className="grid gap-2">
      {questions.map((question) => (
        <div key={question.id} className="m-pan m-flx items-start">
          <span className="m-gr wrap-anywhere">{question.question}</span>
          {question.confidence === null ? null : (
            <Pill tone="ask">
              {t("card.confidence", { confidence: question.confidence })}
            </Pill>
          )}
        </div>
      ))}
    </div>
  );
}
