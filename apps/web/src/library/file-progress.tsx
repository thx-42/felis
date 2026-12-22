import type {
  DocumentProblem,
  DocumentStage,
  DocumentSummary,
} from "@felis/shared";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { useRetryDocument } from "./document-queries.ts";
import type { LibraryScope } from "./queries.ts";

const activeStages = new Set<DocumentStage>(["queued", "text", "analysis"]);

const stageKeys = {
  queued: "library.files.stage.queued",
  text: "library.files.stage.text",
  analysis: "library.files.stage.analysis",
  done: "library.files.stage.done",
  textOnly: "library.files.stage.textOnly",
  failed: "library.files.stage.failed",
} as const;

const problemKeys = {
  unreadableType: "library.files.problem.unreadableType",
  damaged: "library.files.problem.damaged",
  missing: "library.files.problem.missing",
  noText: "library.files.problem.noText",
  noReader: "library.files.problem.noReader",
  agentFailed: "library.files.problem.agentFailed",
} as const satisfies Record<DocumentProblem, string>;

const stepOrder = ["queued", "text", "analysis"] as const;

const stepKeys = {
  queued: "library.files.steps.queued",
  text: "library.files.steps.text",
  analysis: "library.files.steps.analysis",
} as const;

const checkPath = "M3 6.5l2 2 4-4.5";

/** A small chip telling where a file is in its reading, or why it stopped. */
export function StageChip({
  stage,
  position,
  waiting = false,
}: {
  stage: DocumentStage;
  position: number | null;
  /** Its text is read; the agent reads it when someone asks. */
  waiting?: boolean;
}) {
  const { t } = useTranslation("rooms");
  if (stage === "done") {
    return (
      <span
        role="img"
        aria-label={t(stageKeys.done)}
        className="t3 inline-flex flex-none items-center"
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d={checkPath} />
        </svg>
      </span>
    );
  }
  const label = waiting
    ? t("library.files.waiting")
    : stage === "queued"
      ? position !== null
        ? t("library.files.stage.queuedAt", { position })
        : t(stageKeys.queued)
      : t(stageKeys[stage]);
  return (
    <span
      className={cn(
        "inline-flex flex-none items-center gap-1.5 text-xs",
        stage === "failed"
          ? "font-medium text-danger"
          : stage === "textOnly" && !waiting
            ? "text-warn"
            : "t3",
      )}
    >
      {activeStages.has(stage) ? (
        <span
          aria-hidden="true"
          className="inline-block size-1.5 flex-none animate-pulse rounded-full bg-accent"
        />
      ) : null}
      {label}
    </span>
  );
}

function currentStep(stage: DocumentStage): number {
  if (stage === "done") return stepOrder.length;
  if (stage === "queued") return 0;
  if (stage === "text" || stage === "failed") return 1;
  return 2;
}

function markerTone(
  passed: boolean,
  now: boolean,
  stage: DocumentStage,
): string {
  if (passed) return "border-ok/40 bg-ok/15 text-ok";
  if (!now) return "border-line text-ink-3";
  if (stage === "failed") return "border-danger bg-danger/15 text-danger";
  if (stage === "textOnly") return "border-warn bg-warn/15 text-warn";
  return "border-accent bg-accent/15 text-accent";
}

function StepItem({
  step,
  index,
  current,
  running,
  stage,
}: {
  step: (typeof stepOrder)[number];
  index: number;
  current: number;
  running: boolean;
  stage: DocumentStage;
}) {
  const { t } = useTranslation("rooms");
  const passed = index < current;
  const now = index === current;
  return (
    <li className="flex min-w-0 flex-1 flex-col gap-1.5">
      <span className="flex items-center gap-1.5">
        <span
          className={cn(
            "flex size-5 flex-none items-center justify-center rounded-full border text-[11px] font-semibold",
            markerTone(passed, now, stage),
            now && running && "animate-pulse",
          )}
        >
          {passed ? (
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={checkPath} />
            </svg>
          ) : (
            index + 1
          )}
        </span>
        {index < stepOrder.length - 1 ? (
          <span
            aria-hidden="true"
            className={cn(
              "h-px min-w-2 flex-1",
              passed ? "bg-ok/40" : "bg-line",
            )}
          />
        ) : null}
      </span>
      <span
        className={cn(
          "text-[11px] leading-tight",
          passed || now ? "text-ink" : "t3",
        )}
      >
        {t(stepKeys[step])}
      </span>
    </li>
  );
}

function problemText(
  stage: DocumentStage,
  problem: DocumentProblem | null,
  t: TFunction<"rooms">,
): string {
  if (problem !== null) return t(problemKeys[problem]);
  return t(stage === "failed" ? stageKeys.failed : "library.files.waiting");
}

function StopNotice({
  scope,
  path,
  stage,
  problem,
}: {
  scope: LibraryScope;
  path: string;
  stage: DocumentStage;
  problem: DocumentProblem | null;
}) {
  const { t } = useTranslation("rooms");
  const retry = useRetryDocument(scope, path);
  return (
    <div className="flex flex-col gap-2 rounded-sm border border-line bg-surface p-3">
      <p
        role="alert"
        className={cn(
          "text-sm leading-snug",
          stage === "failed" ? "text-danger" : "text-warn",
        )}
      >
        {problemText(stage, problem, t)}
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={retry.isPending}
          onClick={() => retry.mutate()}
        >
          {retry.isPending
            ? t("library.files.retrying")
            : t("library.files.retry")}
        </Button>
        {retry.isError ? (
          <p role="alert" className="text-xs text-danger">
            {errorText(retry.error)}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** The three reading steps, with the reason and a retry button when stopped. */
export function ReadingSteps({
  scope,
  doc,
}: {
  scope: LibraryScope;
  doc: Pick<DocumentSummary, "path" | "stage" | "problem">;
}) {
  const current = currentStep(doc.stage);
  const stopped = doc.stage === "textOnly" || doc.stage === "failed";
  return (
    <div className="flex w-full flex-col gap-3">
      <ol className="flex w-full items-start gap-1.5">
        {stepOrder.map((step, index) => (
          <StepItem
            key={step}
            step={step}
            index={index}
            current={current}
            running={activeStages.has(doc.stage)}
            stage={doc.stage}
          />
        ))}
      </ol>
      {stopped ? (
        <StopNotice
          scope={scope}
          path={doc.path}
          stage={doc.stage}
          problem={doc.problem}
        />
      ) : null}
    </div>
  );
}
