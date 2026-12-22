import { join } from "node:path";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";

export const fixtures = join(import.meta.dirname, "../documents/testing");

export const usage = {
  inputTokens: {
    total: 12,
    noCache: 12,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 3, text: 3, reasoning: undefined },
};

type ReadingData = {
  key: string;
  value: string;
  where: string;
  group?: string | null;
  highlight?: boolean;
};

export type ReadingParty = {
  name: string;
  kind: "person" | "company";
  role?: string | null;
  data: ReadingData[];
  about?: { text: string; fromKnowledge: boolean; confidence: number } | null;
};

export type ReadingFollowUp = {
  title: string;
  due: string | null;
  dueConfidence: number;
  replyTo: string | null;
  replyConfidence: number;
  question?: string | null;
  draft?: "prepare" | "offer" | "none";
};

export type Reading = {
  title?: string | null;
  type: string;
  date: string | null;
  summary: string;
  data: ReadingData[];
  parties: ReadingParty[];
  followUp: ReadingFollowUp | null;
  /** What the model answers when asked for a reply; without it, it fails. */
  draftText?: string;
};

/** Only the draft request has a schema with that one field. */
const asksDraft = (prompt: unknown) =>
  JSON.stringify(prompt).includes(String.raw`\"required\":[\"draft\"]`);

/** The model both chats (Moka's introduction) and reads library files. */
export function readingModel({ draftText, ...reply }: Reading) {
  const reading = JSON.stringify({
    ...reply,
    parties: reply.parties.map((p) => ({
      ...p,
      data: p.data.map((f) => ({ confidence: 80, ...f })),
    })),
  });
  return new MockLanguageModelV4({
    doGenerate: async ({ prompt }) => ({
      content: [
        {
          type: "text",
          text: asksDraft(prompt)
            ? JSON.stringify({ draft: draftText })
            : reading,
        },
      ],
      finishReason: { unified: "stop", raw: "stop" },
      usage,
      warnings: [],
    }),
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start" as const, id: "t" },
          { type: "text-delta" as const, id: "t", delta: "Salut." },
          { type: "text-end" as const, id: "t" },
          {
            type: "finish" as const,
            finishReason: { unified: "stop" as const, raw: "stop" },
            usage,
          },
        ],
        initialDelayInMs: null,
        chunkDelayInMs: null,
      }),
    }),
  });
}

type BrowserLike = {
  get(path: string, init?: RequestInit): Promise<Response>;
};

export function upload(
  browser: BrowserLike,
  base: string,
  fileName: string,
  type: string,
  bytes: Uint8Array,
): Promise<Response> {
  const form = new FormData();
  form.append("file", new File([new Uint8Array(bytes)], fileName, { type }));
  return browser.get(`${base}/documents`, { method: "POST", body: form });
}

export const pathQuery = (path: string) => `path=${encodeURIComponent(path)}`;
