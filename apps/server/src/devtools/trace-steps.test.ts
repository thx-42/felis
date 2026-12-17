import { expect, test } from "vitest";
import type { Loaded, StepRow } from "./trace-load.ts";
import { type RunInfo, stepEntries } from "./trace-steps.ts";

function stepRow(overrides: Partial<StepRow>): StepRow {
  return {
    id: "step-1",
    runId: "run-1",
    threadId: "thread-1",
    startedAt: new Date(10_000),
    firstTokenAt: null,
    endedAt: new Date(10_500),
    instructionsHash: "h-inst",
    piecesHash: "h-pieces",
    toolsHash: "h-tools",
    messageHashes: [],
    responseHashes: [],
    reasoning: null,
    inputTokens: 100,
    cachedInputTokens: null,
    outputTokens: 20,
    reasoningTokens: null,
    finishReason: "stop",
    error: null,
    ...overrides,
  };
}

const runs = new Map<string, RunInfo>([
  ["run-1", { id: "run-1", agent: "minou", model: "m", provider: "p" }],
]);

function loadedOf(
  steps: StepRow[],
  blobs: Map<string, unknown>,
  calls: { callId: string; toolName?: string }[] = [],
): Loaded {
  return { steps, blobs, calls } as unknown as Loaded;
}

test("a missing earlier message blob does not drop or shift later images", () => {
  const imageMsg = {
    role: "user",
    content: [{ type: "file", mediaType: "image/png", data: "[100 bytes]" }],
  };
  const blobs = new Map<string, unknown>([
    ["h-inst", "System"],
    ["h-pieces", []],
    ["h-tools", []],
    ["h-image", imageMsg],
  ]);
  const loaded = loadedOf(
    [
      stepRow({ id: "s1", messageHashes: ["h-missing", "h-image"] }),
      stepRow({
        id: "s2",
        startedAt: new Date(12_000),
        messageHashes: ["h-missing", "h-image"],
      }),
    ],
    blobs,
  );

  const entries = stepEntries(loaded, runs);
  const images = entries.filter((entry) => entry.type === "IMAGE");
  // Seen once on step 1 despite the missing blob before it, and deduplicated on step 2.
  expect(images).toHaveLength(1);
  expect(images[0]).toMatchObject({ type: "IMAGE", mediaType: "image/png" });
});

test("a request carries its short prefix hash and both raw hashes", () => {
  const blobs = new Map<string, unknown>([
    ["instructions-hash-full", "System"],
    ["pieces-hash-full", []],
    ["tools-hash-full", []],
  ]);
  const loaded = loadedOf(
    [
      stepRow({
        instructionsHash: "instructions-hash-full",
        piecesHash: "pieces-hash-full",
        toolsHash: "tools-hash-full",
      }),
    ],
    blobs,
  );

  const request = stepEntries(loaded, runs).find(
    (entry) => entry.type === "REQUEST",
  );
  expect(request).toMatchObject({
    type: "REQUEST",
    prefixHash: "instruct:tools-ha",
    raw: {
      instructionsHash: "instruct",
      toolsHash: "tools-ha",
    },
  });
});

test("card tool calls missing from the tool_call table appear as CALL entries", () => {
  const cardInput = { title: "Graphique", html: "<div>1234567890</div>" };
  const response = {
    role: "assistant",
    content: [
      {
        type: "tool-call",
        toolCallId: "card-1",
        toolName: "show_html",
        input: cardInput,
      },
      {
        type: "tool-call",
        toolCallId: "loop-1",
        toolName: "shell",
        input: { command: "ls" },
      },
    ],
  };
  const blobs = new Map<string, unknown>([
    ["h-inst", "System"],
    ["h-pieces", []],
    ["h-tools", []],
    ["h-response", response],
  ]);
  const loaded = loadedOf(
    [stepRow({ responseHashes: ["h-response"] })],
    blobs,
    [{ callId: "loop-1", toolName: "shell" }],
  );

  const calls = stepEntries(loaded, runs).filter(
    (entry) => entry.type === "CALL",
  );
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({
    type: "CALL",
    tool: "show_html",
    summary: `Graphique · ${cardInput.html.length} chars HTML`,
    tokens: Math.ceil(JSON.stringify(cardInput).length / 4),
    raw: { callId: "card-1", input: cardInput },
  });
});

test("TOOLS lists each tool with its serialized token estimate, heaviest first", () => {
  const tools = [
    {
      name: "small",
      description: "Small tool",
      inputSchema: { type: "object" },
    },
    {
      name: "big",
      description: "Big tool",
      inputSchema: {
        type: "object",
        properties: {
          body: { type: "string", description: "x".repeat(400) },
        },
      },
    },
  ];
  const blobs = new Map<string, unknown>([
    ["h-inst", "System"],
    ["h-pieces", []],
    ["h-tools", tools],
  ]);
  const loaded = loadedOf([stepRow({})], blobs);

  const toolsEntry = stepEntries(loaded, runs).find(
    (entry) => entry.type === "TOOLS",
  );
  if (toolsEntry?.type !== "TOOLS") throw new Error("TOOLS entry expected");
  const content = toolsEntry.content ?? "";
  const bigTokens = Math.ceil(JSON.stringify(tools[1]).length / 4);
  const smallTokens = Math.ceil(JSON.stringify(tools[0]).length / 4);
  expect(content).toContain(`big (~${bigTokens} tok): Big tool`);
  expect(content).toContain(`small (~${smallTokens} tok): Small tool`);
  expect(content.indexOf("big (")).toBeLessThan(content.indexOf("small ("));
});

test("pieces count against SYSTEM only when sent there, else against the messages", () => {
  const skills = `Skills: ${"s".repeat(400)}`;
  const memories = `Memories: ${"m".repeat(800)}`;
  const instructions = `${"i".repeat(400)}\n${skills}`;
  const user = `<felis-context>\n${memories}\n</felis-context>\nHi`;
  const blobs = new Map<string, unknown>([
    ["h-inst", instructions],
    [
      "h-pieces",
      [
        { kind: "skills", text: skills },
        { kind: "memories", text: memories },
      ],
    ],
    ["h-tools", []],
    ["h-user", { role: "user", content: user }],
  ]);
  const step = stepRow({ messageHashes: ["h-user"], inputTokens: null });
  const entries = stepEntries(loadedOf([step], blobs), runs);
  const tok = (text: string) => Math.ceil(text.length / 4);

  const system = entries.find((entry) => entry.type === "SYSTEM");
  expect(system?.tokens).toBe(tok(instructions) - tok(skills));
  const pieces = entries.filter((entry) => entry.type === "CONTEXT");
  expect(
    pieces.map((entry) => entry.type === "CONTEXT" && entry.inSystem),
  ).toEqual([true, false]);
  const request = entries.find((entry) => entry.type === "REQUEST");
  if (request?.type !== "REQUEST") throw new Error("REQUEST entry expected");
  expect(request.composition).toMatchObject({
    system: tok(instructions) - tok(skills),
    context: tok(skills) + tok(memories),
    messages: tok(user) - tok(memories),
  });
});
