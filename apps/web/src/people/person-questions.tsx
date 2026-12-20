import type { PersonQuestion } from "@felis/shared";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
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
    <div className="mb-3 flex flex-col gap-3 rounded-lg border border-line-2 bg-surface p-4">
      <h3 className="text-[15px] leading-snug font-semibold">
        {t(
          question.kind === "match"
            ? "questions.matchTitle"
            : "questions.title",
        )}
      </h3>
      <p className="text-sm text-ink-2 wrap-anywhere">{question.question}</p>
      {error === null ? null : (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="accent"
          disabled={answer.isPending}
          onClick={() => answer.mutate("yes")}
        >
          {t("questions.yes")}
        </Button>
        <Button
          variant="secondary"
          disabled={answer.isPending}
          onClick={() => answer.mutate("no")}
        >
          {t("questions.no")}
        </Button>
      </div>
    </div>
  );
}

/** The people questions waiting in Today: « Je note ça ? », Oui or Non. */
export function PersonQuestions({ workspaceId }: { workspaceId: string }) {
  const questions = usePersonQuestions(workspaceId).data ?? [];
  if (questions.length === 0) return null;
  return (
    <div className="flex flex-col">
      {questions.map((question) => (
        <QuestionCard
          key={question.id}
          workspaceId={workspaceId}
          question={question}
        />
      ))}
    </div>
  );
}
