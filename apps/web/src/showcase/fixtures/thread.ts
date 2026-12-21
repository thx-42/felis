import type { Message, ThreadState, ToolCall } from "@felis/shared";
import { showcaseCopy } from "../copy.ts";
import { emitEvent, on } from "../fake-api.ts";

const copy = showcaseCopy();
const noMentions = {
  members: [],
  files: [],
  artifacts: [],
  cards: [],
  skills: [],
};
const message = (
  id: string,
  author: string,
  at: string,
  bodyMd: string,
  extra: Partial<Message> = {},
): Message => ({
  id,
  authorMemberId: `m-${author}`,
  bodyMd,
  runId: null,
  createdAt: `2026-03-14T${at}:00.000Z`,
  card: null,
  mentions: noMentions,
  ...extra,
});

const messages: Message[] = [
  message("msg-1", "minou", "06:30", copy.thread.summary, {
    runId: "run-minou",
  }),
  message("msg-2", "luna", "06:41", copy.thread.trains, {
    runId: "run-luna",
  }),
  message("msg-3", "camille", "07:48", copy.thread.ask, {
    mentions: { ...noMentions, members: ["m-caramel"] },
  }),
  message("msg-4", "caramel", "07:49", copy.thread.quote, {
    runId: "run-caramel",
    card: {
      kind: "choices",
      question: copy.thread.question,
      options: [copy.thread.choices.oak, copy.thread.choices.laminate],
      details: [copy.thread.details.oak, copy.thread.details.laminate],
      multiple: false,
    },
  }),
];

const run = (id: string, member: string, at: string) => ({
  id,
  agentMemberId: `m-${member}`,
  status: "done" as const,
  model: "demo",
  error: null,
  usage: null,
  startedAt: `2026-03-14T${at}:00.000Z`,
  text: "",
});

const call = (
  id: string,
  toolName: string,
  summary: string,
  output: string,
  input: Record<string, unknown>,
): ToolCall => ({
  id,
  runId: "run-luna",
  toolName,
  summary,
  input,
  status: "done",
  output,
  exitCode: null,
  startedAt: "2026-03-14T06:39:00.000Z",
  endedAt: "2026-03-14T06:39:04.000Z",
});

const toolCalls: ToolCall[] = [
  call(
    "tc-1",
    "web_search",
    copy.thread.search.summary,
    copy.thread.search.output,
    { query: copy.thread.search.summary },
  ),
  call(
    "tc-2",
    "web_fetch",
    "https://www.sncf-connect.com/lisbonne",
    copy.thread.fetch.output,
    { url: "https://www.sncf-connect.com/lisbonne" },
  ),
];

const state: ThreadState = {
  messages,
  selfMemberId: "m-camille",
  origin: null,
  runs: [
    run("run-minou", "minou", "06:29"),
    run("run-luna", "luna", "06:38"),
    run("run-caramel", "caramel", "07:48"),
  ],
  toolCalls,
  cursor: 1,
};

const replies = [copy.thread.replies.noted, copy.thread.replies.received];
let sent = 0;

const addMessage = (
  author: string,
  bodyMd: string,
  extra: Partial<Message> = {},
): Message => {
  const msg = {
    ...message(
      `msg-live-${messages.length + 1}`,
      author,
      "07:51",
      bodyMd,
      extra,
    ),
    createdAt: new Date().toISOString(),
  };
  messages.push(msg);
  state.cursor += 1;
  emitEvent({
    seq: state.cursor,
    type: "message.created",
    payload: { messageId: msg.id, threadId: "t-general" },
  });
  return msg;
};

const sentBody = (init?: RequestInit): string => {
  try {
    const parsed: unknown = JSON.parse(String(init?.body ?? "{}"));
    const body = (parsed as { bodyMd?: unknown }).bodyMd;
    return typeof body === "string" ? body : "";
  } catch {
    return "";
  }
};

on(/^\/api\/threads\/[^/]+\/messages$/, (_url, init) => {
  if (init?.method !== "POST") return state;
  const mine = addMessage("camille", sentBody(init));
  const reply = replies[sent++ % replies.length] ?? "";
  setTimeout(() => addMessage("minou", reply), 1800);
  return mine;
});
on(/^\/api\/threads\/[^/]+\/(read|skip-question|handover)$/, () => ({
  ok: true,
}));
on(/^\/api\/tool-calls\/[^/]+\/decision$/, () => ({ ok: true }));
