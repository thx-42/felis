import type { Card, Locale, RunUsage } from "@felis/shared";
import type { ModelMessage, ToolResultPart } from "ai";
import { rosterNote } from "../agents/roster.ts";
import { isOwnPrivateThread } from "../agents/seat.ts";
import { contextPieces } from "../devtools/pieces.ts";
import { AppError } from "../errors.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { memoryBlock } from "../memory/memory-note.ts";
import { skillCatalog, workspaceSkills } from "../skills/use-skill.ts";
import { actOnCall, runsAction } from "./actions.ts";
import { computerNote } from "./computer-note.ts";
import {
  type ExecuteDeps,
  type Job,
  prepare,
  type Step,
  type ToolRequest,
} from "./execute.ts";
import { asksHuman, handoverAsk, handoverToolName } from "./handover.ts";
import { takeSteers } from "./held.ts";
import { stepWithImages } from "./image-step.ts";
import { joinedImages } from "./images.ts";
import { unreachableNote } from "./mcp-run.ts";
import { mentionedExtras } from "./mentioned.ts";
import { loadSteps, pauseRun, postText, saveSteps } from "./pause.ts";
import { projectsNote, projectsOfRun } from "./project-actions.ts";
import { projectThreadNote } from "./project-thread-note.ts";
import { buildPrompt } from "./prompt.ts";
import { type Screen, withScreen } from "./screen-view.ts";
import { stepCap } from "./step-cap.ts";
import { firstCard, openCalls, ownResults } from "./step-results.ts";
import { callsByModelId, runCalls } from "./tool-calls.ts";
import { askUserInput } from "./tools.ts";

export type LoopEnd =
  | { status: "done"; usage: RunUsage | undefined; card?: Card | undefined }
  | { status: "waiting" };

type Prepared = Awaited<ReturnType<typeof prepare>>;

function addUsage(
  total: RunUsage | undefined,
  more: RunUsage | undefined,
): RunUsage | undefined {
  if (!more) return total;
  const sum = (a?: number, b?: number) =>
    a === undefined && b === undefined ? undefined : (a ?? 0) + (b ?? 0);
  const input = sum(total?.inputTokens, more.inputTokens);
  const output = sum(total?.outputTokens, more.outputTokens);
  return {
    ...(input !== undefined && { inputTokens: input }),
    ...(output !== undefined && { outputTokens: output }),
  };
}

/** Records, authorizes and runs the calls of a step that act. */
async function actOn(
  deps: ExecuteDeps,
  job: Job,
  prepared: Prepared,
  input: { calls: ToolRequest[]; signal: AbortSignal; screen: Screen },
): Promise<void> {
  const { header } = prepared.file;
  const { calls, signal } = input;
  for (const call of calls) {
    deps.devtools?.toolStarted(job.runId, call.toolName);
    const row = await actOnCall(deps, job, header, call, { signal }).finally(
      () => deps.devtools?.toolEnded(job.runId),
    );
    // This loop gives the model text only, but for its own screen: it needs
    // the picture to know where to click.
    const images = row && deps.mcp?.takeImages(row.id);
    const screenshot =
      call.toolName === "screen_screenshot" ||
      call.toolName === "mac_screenshot";
    if (screenshot && !input.screen.imagesRefused) {
      input.screen.latest = images?.[0];
    }
  }
}

const agentOf = (job: Job, prepared: Prepared) => ({
  memberId: job.agentMemberId,
  appearance: prepared.file.header.appearance,
});

/**
 * The results of the last step's calls, once all are settled; undefined while
 * a human still has to allow a call or answer a question.
 */
async function settle(
  deps: ExecuteDeps,
  job: Job,
  input: { prepared: Prepared; steps: ModelMessage[]; answer?: string },
): Promise<ModelMessage | undefined> {
  const { prepared, steps, answer } = input;
  const open = openCalls(steps);
  const own = await ownResults(deps, job, steps, {
    ...agentOf(job, prepared),
    header: prepared.file.header,
    offered: prepared.mcp.offered,
  });
  const rows = callsByModelId(
    deps.db,
    job.runId,
    open.map((call) => call.toolCallId),
  );
  const content: ToolResultPart[] = [];
  for (const call of open) {
    const row = rows.find((candidate) => candidate.callId === call.toolCallId);
    const value = asksHuman(call.toolName)
      ? answer
      : (own.get(call.toolCallId) ?? row?.resultText ?? undefined);
    if (value === undefined) return undefined;
    content.push({
      type: "tool-result",
      toolCallId: call.toolCallId,
      toolName: call.toolName,
      output: { type: "text", value },
    });
  }
  return { role: "tool", content };
}

/** What a human sent meanwhile to be read now, after the last results. */
function steered(
  deps: ExecuteDeps,
  input: Job & { locale: Locale },
  steps: ModelMessage[],
): ModelMessage[] {
  const steer = takeSteers(deps.db, input);
  if (!steer) return steps;
  const next: ModelMessage[] = [...steps, { role: "user", content: steer }];
  saveSteps(deps.db, input.runId, next);
  return next;
}

/** Pauses on the first question asked, or on a call that needs a decision. */
function pause(deps: ExecuteDeps, job: Job, step: Step): LoopEnd {
  const handover = step.calls.find(
    (call) => call.toolName === handoverToolName,
  );
  const handed = handover && handoverAsk(job.agentMemberId, handover.input);
  if (handed) {
    pauseRun(deps.db, job, handed);
    return { status: "waiting" };
  }
  const asked = step.calls.find((call) => call.toolName === "ask_user");
  const question = askUserInput.safeParse(asked?.input);
  if (!question.success) {
    pauseRun(deps.db, job);
    return { status: "waiting" };
  }
  const { options = [], details, multiple = false } = question.data;
  pauseRun(deps.db, job, {
    question: question.data.question,
    card: {
      kind: "choices",
      question: question.data.question,
      options,
      ...(details === undefined ? {} : { details }),
      multiple,
    },
  });
  return { status: "waiting" };
}

/** What every step of the run reads: tools, skills, notes, joined files. */
async function runContext(deps: ExecuteDeps, job: Job) {
  const prepared = await prepare(deps, job);
  const skills = await workspaceSkills({ ...deps, ...job });
  const locale = workspaceLocale(deps.db, job.workspaceId);
  const roster = await rosterNote(deps.db, job, locale);
  const memories = memoryBlock(
    deps.db,
    { ...job, outside: isOwnPrivateThread(deps.db, job.threadId) },
    locale,
  );
  const pieces = contextPieces([
    ["mcpUnreachable", unreachableNote(prepared.mcp.unreachable, locale)],
    [
      "computer",
      computerNote(
        prepared.file.header,
        { online: deps.computers !== undefined, offered: prepared.mcp.offered },
        locale,
      ),
    ],
    ["roster", roster],
    ["projects", projectsNote(projectsOfRun(deps, job), locale)],
    ["projectThread", await projectThreadNote(deps, job, locale)],
    ["memories", memories],
  ]);
  const note = pieces.map((piece) => piece.text).join("\n");
  job.pieces = [
    ...pieces,
    ...contextPieces([["skills", skillCatalog(skills, locale)]]),
  ];
  const extras = await mentionedExtras({ ...deps, ...job }, job.threadId);
  const images = { current: await joinedImages(deps, job.threadId) };
  const screen: Screen = {};
  return { prepared, skills, locale, note, extras, images, screen };
}

/**
 * Runs or resumes a run: model steps, tool calls and their results, until the
 * agent answers, asks, or a call waits for a human. `answer` replies to the
 * question the run was waiting on.
 */
async function runSteps(
  deps: ExecuteDeps,
  job: Job,
  signal: AbortSignal,
  answer?: string,
): Promise<LoopEnd> {
  const context = await runContext(deps, job);
  const { prepared, skills, locale, note, extras, images, screen } = context;
  let steps = loadSteps(deps.db, job.runId);
  let usage: RunUsage | undefined;
  // An interface shown beside other calls still ends up under the message.
  // A resumed run keeps the one it showed before waiting.
  let card: Card | undefined = firstCard(steps, agentOf(job, prepared))?.card;
  for (let index = 0; index < stepCap(deps.db, job.threadId); index += 1) {
    if (openCalls(steps).length > 0) {
      const results = await settle(deps, job, {
        prepared,
        steps,
        ...(index === 0 && answer !== undefined && { answer }),
      });
      if (!results) {
        pauseRun(deps.db, job);
        return { status: "waiting" };
      }
      steps = [...steps, results];
      saveSteps(deps.db, job.runId, steps);
    }
    steps = steered(deps, { ...job, locale }, steps);
    const build = (shown: typeof images.current, seen: Screen) => {
      const prompt = buildPrompt(deps.db, {
        ...job,
        file: prepared.file,
        steps,
        skills,
        extras,
        images: shown,
        note,
      });
      return withScreen(prompt, seen, locale);
    };
    const step = await stepWithImages(deps, job, {
      prepared,
      signal,
      images,
      screen,
      build,
    });
    usage = addUsage(usage, step.usage);
    job.usage = usage;
    card ??= step.card;
    if (step.calls.length === 0) return { status: "done", usage, card };
    steps = [...steps, ...step.messages];
    saveSteps(deps.db, job.runId, steps);
    // A question keeps the words before it in its own message.
    if (step.calls.some((call) => runsAction(call.toolName))) {
      postText(deps.db, job);
    }
    await actOn(deps, job, prepared, {
      calls: step.calls,
      signal,
      screen,
    });
    signal.throwIfAborted();
    const results = await settle(deps, job, { prepared, steps });
    if (!results) return pause(deps, job, step);
  }
  throw new AppError("RUN_TOO_LONG", "runs:errors.tooLong", {
    params: { maxSteps: stepCap(deps.db, job.threadId) },
  });
}

export async function runLoop(
  deps: ExecuteDeps,
  job: Job,
  signal: AbortSignal,
  answer?: string,
): Promise<LoopEnd> {
  try {
    return await runSteps(deps, job, signal, answer);
  } finally {
    deps.devtools?.runEnded(job.runId);
    const ids = runCalls(deps.db, job.runId).map((row) => row.id);
    deps.mcp?.discardImages(ids);
  }
}
