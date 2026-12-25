import type { DevtoolsEntry, DevtoolsTrace } from "@felis/shared";
import type { Database } from "../db/database.ts";
import type { Pricing } from "../providers/pricing.ts";
import { applyCosts } from "./trace-cost.ts";
import { type Loaded, loadThread, type ToolCallRow } from "./trace-load.ts";
import { estimate } from "./trace-sizes.ts";
import { type RunInfo, stepEntries } from "./trace-steps.ts";

const none = { durationMs: null, raw: null };

function messageEntries(loaded: Loaded): DevtoolsEntry[] {
  return loaded.messages.map((row): DevtoolsEntry => {
    const who = loaded.handles.get(row.authorMemberId);
    const author = who?.handle ?? row.authorMemberId;
    const base = {
      ...none,
      id: row.id,
      at: row.createdAt.getTime(),
      runId: row.runId,
      tokens: estimate(row.bodyMd),
      category: "messages" as const,
      content: row.bodyMd,
      raw: { hidden: row.hidden, replyToId: row.replyToId, card: row.card },
    };
    if (who?.kind !== "agent") return { ...base, type: "USER", author };
    return { ...base, type: row.runId ? "RESPONSE" : "AGENT", author };
  });
}

/** A call shows three times: asked by the model, judged, answered. */
function callEntries(
  call: ToolCallRow,
  deciders: Loaded["deciders"],
): DevtoolsEntry[] {
  const at = call.startedAt.getTime();
  const base = { runId: call.runId, durationMs: null, tool: call.toolName };
  const input = JSON.stringify(call.inputJson ?? null);
  const entries: DevtoolsEntry[] = [
    {
      ...base,
      id: `${call.id}:call`,
      type: "CALL",
      at,
      summary: call.summary,
      tokens: estimate(input),
      category: "messages",
      content: JSON.stringify(call.inputJson ?? null, null, 2),
      raw: { callId: call.callId, input: call.inputJson },
    },
    {
      ...base,
      id: `${call.id}:auth`,
      type: "AUTH",
      at: at + 1,
      verdict: call.verdict,
      decidedBy: call.decidedBy
        ? (deciders.get(call.decidedBy) ?? call.decidedBy)
        : null,
      tokens: null,
      category: null,
      content: call.guardReason,
      raw: {
        verdict: call.verdict,
        status: call.status,
        guardReason: call.guardReason,
      },
    },
  ];
  if (call.resultText === null && !call.endedAt) return entries;
  const ended = call.endedAt?.getTime() ?? at;
  entries.push({
    ...base,
    id: `${call.id}:result`,
    type: "RESULT",
    at: Math.max(ended, at + 2),
    durationMs: ended - at,
    status: call.status,
    exitCode: call.exitCode,
    tokens: call.resultText === null ? null : estimate(call.resultText),
    category: "results",
    content: call.resultText,
    raw: {
      status: call.status,
      exitCode: call.exitCode,
      display: call.displayText,
    },
  });
  return entries;
}

function runInfos(loaded: Loaded): Map<string, RunInfo> {
  return new Map(
    loaded.runs.map(({ run, providerName }) => [
      run.id,
      {
        id: run.id,
        agent:
          loaded.handles.get(run.agentMemberId)?.handle ?? run.agentMemberId,
        model: run.model,
        provider: providerName ?? run.providerId,
      },
    ]),
  );
}

function runErrors(loaded: Loaded): DevtoolsEntry[] {
  return loaded.runs.flatMap(({ run }): DevtoolsEntry[] =>
    run.error
      ? [
          {
            ...none,
            id: `${run.id}:error`,
            type: "ERROR",
            at: (run.endedAt ?? run.startedAt).getTime(),
            runId: run.id,
            tokens: null,
            category: null,
            content: run.error,
            raw: { status: run.status },
          },
        ]
      : [],
  );
}

const order: DevtoolsEntry["type"][] = [
  "SYSTEM",
  "TOOLS",
  "CONTEXT",
  "USER",
  "AGENT",
  "IMAGE",
  "REQUEST",
  "THINK",
  "RESPONSE",
  "CALL",
  "AUTH",
  "RESULT",
  "ERROR",
];

/** A thread as its devtools show it: every entry, in the order it happened. */
export function threadTrace(
  db: Database,
  threadId: string,
  version: string,
  pricing?: Pricing | undefined,
): DevtoolsTrace {
  const loaded = loadThread(db, threadId);
  const runs = runInfos(loaded);
  const traced = new Set(loaded.steps.map((step) => step.runId));
  const rawEntries = [
    ...messageEntries(loaded),
    ...stepEntries(loaded, runs),
    ...loaded.calls.flatMap((call) => callEntries(call, loaded.deciders)),
    ...runErrors(loaded),
  ].sort(
    (a, b) => a.at - b.at || order.indexOf(a.type) - order.indexOf(b.type),
  );
  const runCosts = new Map(
    loaded.runs.map(({ run }) => [
      run.id,
      { providerId: run.providerId, model: run.model },
    ]),
  );
  const priced = applyCosts(
    db,
    loaded.place.channel.workspaceId,
    pricing,
    rawEntries,
    runCosts,
  );
  const { thread, channel } = loaded.place;
  return {
    threadId,
    title: thread.title,
    channel: channel.name,
    version,
    runs: loaded.runs.map(({ run }) => {
      const info = runs.get(run.id);
      return {
        id: run.id,
        agent: info?.agent ?? run.agentMemberId,
        model: run.model,
        provider: info?.provider ?? run.providerId,
        status: run.status,
        traced: traced.has(run.id),
        startedAt: run.startedAt.getTime(),
      };
    }),
    entries: priced.entries,
    costUsd: priced.costUsd,
  };
}
