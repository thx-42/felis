import type { PersonQuestion } from "@felis/shared";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { NeedCard } from "../dms/need-card.tsx";
import { hueFor } from "../kit/hash-hue.ts";
import { ApiError } from "../lib/api.ts";
import { Button } from "../ui/button.tsx";
import { peopleErrorText } from "./people-errors.ts";
import {
  useAnswerPersonQuestion,
  usePersonQuestions,
} from "./people-queries.ts";

function questionError(error: unknown, t: TFunction<"people">): string | null {
  if (error === null || error === undefined) return null;
  if (error instanceof ApiError && error.status === 409) {
    return t("questions.alreadyAnswered");
  }
  return peopleErrorText(error, t);
}

function QuestionCard({
  workspaceId,
  question,
}: {
  workspaceId: string;
  question: PersonQuestion;
}) {
  const { t } = useTranslation("people");
  const answer = useAnswerPersonQuestion(workspaceId, question.id);
  const error = questionError(answer.error, t);
  return (
    <NeedCard
      hue={hueFor(question.cardId ?? question.id)}
      title={t(
        question.kind === "match" ? "questions.matchTitle" : "questions.title",
      )}
    >
      <p className="text-ink-2 wrap-anywhere">{question.question}</p>
      {error === null ? null : (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="m-two">
        <Button
          size="key"
          variant="secondary"
          disabled={answer.isPending}
          onClick={() => answer.mutate("no")}
        >
          {t("questions.no")}
        </Button>
        <Button
          size="key"
          variant="accent"
          disabled={answer.isPending}
          onClick={() => answer.mutate("yes")}
        >
          {t("questions.yes")}
        </Button>
      </div>
    </NeedCard>
  );
}

/** The people questions waiting in Today: « Je note ça ? », Oui or Non. */
export function PersonQuestions({ workspaceId }: { workspaceId: string }) {
  const questions = usePersonQuestions(workspaceId).data ?? [];
  return questions.map((question) => (
    <QuestionCard
      key={question.id}
      workspaceId={workspaceId}
      question={question}
    />
  ));
}
