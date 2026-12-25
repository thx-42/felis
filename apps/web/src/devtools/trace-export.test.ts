import { devtoolsTraceSchema } from "@felis/shared";
import { expect, test } from "vitest";
import { exportJson, exportText } from "./trace-export.ts";
import { exportFileName } from "./trace-file-name.ts";
import { formatClock, formatNumber, parseWindowTokens } from "./use-trace.ts";

const start = Date.UTC(2026, 11, 17, 14, 1, 0);
const base = {
  at: start,
  durationMs: null,
  runId: "r1",
  tokens: null,
  category: null,
  content: null,
  raw: null,
};

const trace = devtoolsTraceSchema.parse({
  threadId: "thread-1",
  title: "Build nightly cassé",
  channel: "dev",
  version: "0.5.0-nightly.202612170210",
  runs: [
    {
      id: "r1",
      agent: "minou",
      model: "deepseek-v4.1-flash",
      provider: "OpenCode Go",
      status: "done",
      traced: true,
      startedAt: start,
    },
  ],
  entries: [
    {
      ...base,
      id: "e0",
      tokens: 3000,
      category: "system",
      content: "Tu es Minou.",
      type: "SYSTEM",
      agent: "minou",
    },
    {
      ...base,
      id: "e1",
      at: start + 1000,
      tokens: 200,
      category: "messages",
      content: "Bonjour\nDeuxième ligne",
      type: "USER",
      author: "teo",
    },
    {
      ...base,
      id: "e2",
      at: start + 4000,
      durationMs: 1200,
      raw: { id: "req-1" },
      type: "REQUEST",
      index: 1,
      model: "deepseek-v4.1-flash",
      provider: "OpenCode Go",
      inputTokens: 3200,
      cachedInputTokens: 0,
      outputTokens: 100,
      reasoningTokens: null,
      finishReason: "stop",
      composition: {
        system: 3000,
        tools: 0,
        context: 0,
        messages: 200,
        results: 0,
        images: 0,
      },
      measured: true,
      error: null,
    },
    {
      ...base,
      id: "e3",
      at: start + 6000,
      durationMs: 500,
      tokens: 9000,
      category: "results",
      content: "ligne 1\nligne 2",
      type: "RESULT",
      tool: "shell",
      status: "done",
      exitCode: 0,
    },
    {
      ...base,
      id: "e4",
      at: start + 7000,
      content: "boum",
      type: "ERROR",
    },
  ],
});

const options = {
  windowTokens: 128000,
  locale: "fr" as const,
  now: Date.UTC(2026, 11, 17, 14, 10),
};

test("the text export has the header, one line per entry and its problems", () => {
  const text = exportText(trace, options);
  expect(text).toContain("felis devtools · export");
  expect(text).toContain("Build nightly cassé");
  expect(text).toContain("0.5.0-nightly.202612170210");
  expect(text).toContain("Entrées : 5");
  expect(text).toContain(`+${formatNumber(3000, "fr")} tok`);
  expect(text).toContain("Résultat volumineux");
  expect(text).toContain("Bonjour\n  | Deuxième ligne");
  const lines = text.match(/^\[#\d{2} .*$/gm) ?? [];
  expect(lines).toHaveLength(5);
  expect(lines[0]).toContain("SYSTEM");
  expect(lines[2]).toContain("REQUEST");
  expect(lines[3]).toContain("RESULT");
  expect(lines[4]).toContain("ERROR");
});

test("up to #n keeps only the entries up to the chosen one", () => {
  const cut = exportText(trace, { ...options, upTo: 2 });
  expect(cut).toContain("Entrées : 3 (jusqu’à #2)");
  expect(cut.match(/^\[#\d{2} .*$/gm) ?? []).toHaveLength(3);
  expect(cut).not.toContain("RESULT");
  expect(cut).not.toContain("boum");
});

test("the JSON export filters entries and parses as a trace again", () => {
  const cut = devtoolsTraceSchema.parse(
    JSON.parse(exportJson(trace, { ...options, upTo: 1 })),
  );
  expect(cut.title).toBe("Build nightly cassé");
  expect(cut.entries.map((entry) => entry.id)).toEqual(["e0", "e1"]);
  const full = devtoolsTraceSchema.parse(
    JSON.parse(exportJson(trace, options)),
  );
  expect(full.entries).toHaveLength(5);
  expect(full.runs).toEqual(trace.runs);
});

test("the download name follows the title slug and format", () => {
  expect(exportFileName("Build nightly cassé", "txt")).toBe(
    "felis-devtools-build-nightly-casse.txt",
  );
  expect(exportFileName("Build nightly cassé", "json")).toBe(
    "felis-devtools-build-nightly-casse.json",
  );
});

test("exportText honors the requested locale for translated strings", () => {
  const text = exportText(trace, { ...options, locale: "en" });
  expect(text).toContain("Entries: 5");
  expect(text).toContain("Large result:");
  expect(text).toContain("System prompt · minou");
});

test("unreported cached input tokens export as a dash while zero stays zero", () => {
  const requestLine = (input: typeof trace) =>
    exportText(input, options).match(/^\[#\d{2} .*REQUEST.*$/m)?.[0] ?? "";
  expect(requestLine(trace)).toContain("(cache 0)");
  const unreported = devtoolsTraceSchema.parse({
    ...trace,
    entries: trace.entries.map((entry) =>
      entry.type === "REQUEST" ? { ...entry, cachedInputTokens: null } : entry,
    ),
  });
  expect(requestLine(unreported)).toContain("(cache —)");
});

test("the text export shows the request prefix hash", () => {
  const withPrefix = devtoolsTraceSchema.parse({
    ...trace,
    entries: trace.entries.map((entry) =>
      entry.type === "REQUEST"
        ? { ...entry, prefixHash: "instruct:tools-ha" }
        : entry,
    ),
  });
  const line =
    exportText(withPrefix, options).match(/^\[#\d{2} .*REQUEST.*$/m)?.[0] ?? "";
  expect(line).toContain("préfixe instruct:tools-ha");
});

test("CONTEXT lines say where the piece was sent, SYSTEM for older traces", () => {
  const piece = (id: string, inSystem?: boolean) => ({
    ...base,
    id,
    at: start + 500,
    tokens: 40,
    category: "context",
    content: "Mémoire",
    type: "CONTEXT",
    piece: "memories",
    ...(inSystem === undefined ? {} : { inSystem }),
  });
  const contextLines = (entries: unknown[]) =>
    exportText(
      devtoolsTraceSchema.parse({
        ...trace,
        entries: [...trace.entries, ...entries],
      }),
      options,
    ).match(/^\[#\d{2} .*CONTEXT.*$/gm) ?? [];
  const [legacy, system, inContext] = contextLines([
    piece("c1"),
    piece("c2", true),
    piece("c3", false),
  ]);
  expect(legacy).toContain("sous-bloc inclus dans SYSTEM");
  expect(system).toContain("sous-bloc inclus dans SYSTEM");
  expect(inContext).toContain("<felis-context>");
  expect(inContext).not.toContain("SYSTEM");
});

test("the problems export keeps only entries flagged with a problem", () => {
  const text = exportText(trace, { ...options, problemsOnly: true });
  expect(text).toContain("Entrées : 2 (problèmes seulement)");
  expect(text).toMatch(/\[#03 \d{2}:\d{2}:\d{2}\] RESULT/);
  expect(text).toMatch(/\[#04 \d{2}:\d{2}:\d{2}\] ERROR/);
  expect(text).not.toContain("REQUEST");
  const json = devtoolsTraceSchema.parse(
    JSON.parse(exportJson(trace, { ...options, problemsOnly: true })),
  );
  expect(json.entries.map((entry) => entry.type)).toEqual(["RESULT", "ERROR"]);
  const both = exportText(trace, {
    ...options,
    upTo: 3,
    problemsOnly: true,
  });
  expect(both).toMatch(/\[#03 \d{2}:\d{2}:\d{2}\] RESULT/);
  expect(both).not.toMatch(/\[#04 .* ERROR/);
});

test("a REQUEST without text does not repeat its raw response", () => {
  const text = exportText(trace, options);
  expect(text).not.toContain('"req-1"');
});

test("formatClock shows hours, minutes and seconds without milliseconds", () => {
  expect(formatClock(start + 473, "fr")).toMatch(/^\d{2}:\d{2}:\d{2}$/);
});

test("parseWindowTokens accepts positive numbers and rejects empty or invalid drafts", () => {
  expect(parseWindowTokens("")).toBeUndefined();
  expect(parseWindowTokens("   ")).toBeUndefined();
  expect(parseWindowTokens("0")).toBeUndefined();
  expect(parseWindowTokens("-100")).toBeUndefined();
  expect(parseWindowTokens("200000")).toBe(200000);
  expect(parseWindowTokens(" 64000.4 ")).toBe(64000);
});
