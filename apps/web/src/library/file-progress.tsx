import type {
  DocumentProblem,
  DocumentStage,
  DocumentSummary,
} from "@felis/shared";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Pill, Pix } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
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

/** Where a file is in its reading, or why it stopped; nothing once it is read. */
export function StageMark({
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
  if (stage === "done") return null;
  const label = waiting
    ? t("library.files.waiting")
    : stage === "queued" && position !== null
      ? t("library.files.stage.queuedAt", { position })
      : t(stageKeys[stage]);
  return (
    <span className="flex flex-none items-center gap-2">
      <Pill tone={activeStages.has(stage) || waiting ? "plain" : "ask"}>
        {label}
      </Pill>
      {activeStages.has(stage) ? <Pix /> : null}
    </span>
  );
}

function currentStep(stage: DocumentStage): number {
  if (stage === "done") return stepOrder.length;
  if (stage === "queued") return 0;
  if (stage === "text" || stage === "failed") return 1;
  return 2;
}

function StepItem({
  step,
  index,
  current,
  stopped,
}: {
  step: (typeof stepOrder)[number];
  index: number;
  current: number;
  stopped: boolean;
}) {
  const { t } = useTranslation("rooms");
  const now = index === current;
  return (
    <li className="m-fact" aria-current={now ? "step" : undefined}>
      <b className={cn(index > current && "text-ink-3")}>{t(stepKeys[step])}</b>
      {index < current ? <Icon name="ok" /> : null}
      {now && !stopped ? <Pix /> : null}
      {now && stopped ? <Icon name="x" /> : null}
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
    <div className="mt-2 grid gap-[8px]">
      <p role="alert" className="text-warn!">
        {problemText(stage, problem, t)}
      </p>
      <Button
        variant="secondary"
        className="justify-self-start"
        disabled={retry.isPending}
        onClick={() => retry.mutate()}
      >
        {retry.isPending
          ? t("library.files.retrying")
          : t("library.files.retry")}
      </Button>
      {retry.isError ? (
        <p role="alert" className="text-danger!">
          {errorText(retry.error)}
        </p>
      ) : null}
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
    <div className="m-pan">
      <ol className="m-0 list-none p-0">
        {stepOrder.map((step, index) => (
          <StepItem
            key={step}
            step={step}
            index={index}
            current={current}
            stopped={stopped}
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
