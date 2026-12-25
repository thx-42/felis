// A stand-in for `codex app-server` in tests: same JSON-RPC on stdio, turns
// played from CODEX_HOME/fake-script.json, every message logged to
// CODEX_HOME/fake-log.jsonl.
import {
  appendFileSync,
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { z } from "zod";

const home = z.string().parse(process.env.CODEX_HOME);
const authFile = join(home, "fake-auth.json");
const authSchema = z.object({
  email: z.string().nullable(),
  plan: z.string(),
});

function readAuth(): z.infer<typeof authSchema> | null {
  if (!existsSync(authFile)) return null;
  return authSchema.parse(JSON.parse(readFileSync(authFile, "utf8")));
}
const step = z.union([
  z.object({ say: z.string() }),
  z.object({ tool: z.string(), arguments: z.unknown() }),
  z.object({ edit: z.literal(true) }),
  z.object({ quota: z.literal(true) }),
  z.object({ hang: z.literal(true) }),
]);
type Step = z.infer<typeof step>;

const message = z.object({
  id: z.number().optional(),
  method: z.string().optional(),
  params: z.record(z.string(), z.unknown()).optional(),
  result: z.unknown().optional(),
});

let nextId = 1000;
const waiting = new Map<number, (result: unknown) => void>();
const interrupts = new Map<string, () => void>();

function send(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value)}\n`);
}

function ask(method: string, params: unknown): Promise<unknown> {
  const id = nextId++;
  send({ id, method, params });
  return new Promise((resolve) => waiting.set(id, resolve));
}

function script(): Step[] {
  const raw: unknown = JSON.parse(
    readFileSync(join(home, "fake-script.json"), "utf8"),
  );
  return z.array(step).parse(raw);
}

async function play(threadId: string, turnId: string): Promise<void> {
  const about = { threadId, turnId };
  const end = (status: string, error: unknown = null) =>
    send({
      method: "turn/completed",
      params: { threadId, turn: { id: turnId, status, error, items: [] } },
    });
  for (const [index, current] of script().entries()) {
    if ("say" in current) {
      send({
        method: "item/agentMessage/delta",
        params: { ...about, itemId: `m${index}`, delta: current.say },
      });
    } else if ("tool" in current) {
      await ask("item/tool/call", {
        ...about,
        callId: `c${index}`,
        namespace: null,
        tool: current.tool,
        arguments: current.arguments,
      });
    } else if ("edit" in current) {
      await ask("item/fileChange/requestApproval", {
        ...about,
        itemId: `e${index}`,
      });
    } else if ("quota" in current) {
      return end("failed", {
        message: "usage limit",
        codexErrorInfo: "usageLimitExceeded",
      });
    } else {
      await new Promise<void>((resolve) => interrupts.set(threadId, resolve));
      return end("interrupted");
    }
  }
  send({
    method: "thread/tokenUsage/updated",
    params: {
      ...about,
      tokenUsage: { last: { inputTokens: 10, outputTokens: 4 } },
    },
  });
  end("completed");
}

function completeLogin(): void {
  const failed = existsSync(join(home, "fake-login-fails"));
  if (!failed) {
    writeFileSync(
      authFile,
      JSON.stringify({ email: "teo@example.test", plan: "plus" }),
    );
  }
  send({
    method: "account/login/completed",
    params: {
      loginId: "login-1",
      success: !failed,
      error: failed ? "refused" : null,
    },
  });
}

function handleAccount(id: number, method: string): boolean {
  if (method === "account/login/start") {
    send({
      id,
      result: {
        type: "chatgptDeviceCode",
        loginId: "login-1",
        verificationUrl: "https://auth.openai.com/codex/device",
        userCode: "K7QF-2M9D",
      },
    });
    // A login no one finishes, to see what happens if the process dies first.
    if (!existsSync(join(home, "fake-login-hangs"))) {
      // Long enough for a busy browser to show the code before it goes.
      setTimeout(completeLogin, 1000);
    }
  } else if (method === "account/read") {
    const auth = readAuth();
    send({
      id,
      result: {
        account: auth
          ? { type: "chatgpt", email: auth.email, planType: auth.plan }
          : null,
        requiresOpenaiAuth: true,
      },
    });
  } else if (method === "account/rateLimits/read") {
    send({
      id,
      result: {
        rateLimits: {
          primary: {
            usedPercent: 62,
            windowDurationMins: 300,
            resetsAt: 1796400000,
          },
          secondary: {
            usedPercent: 88,
            windowDurationMins: 10080,
            resetsAt: 1796900000,
          },
        },
      },
    });
  } else if (method === "model/list") {
    send({
      id,
      result: {
        data: [
          {
            model: "gpt-6.2-sol",
            displayName: "GPT-6.2 Sol",
            hidden: false,
          },
          { model: "gpt-old", displayName: "Old", hidden: true },
        ],
        nextCursor: null,
      },
    });
  } else if (method === "account/logout") {
    rmSync(authFile, { force: true });
    send({ id, result: {} });
  } else {
    return false;
  }
  return true;
}

function handle(
  id: number,
  method: string,
  params: Record<string, unknown>,
): void {
  const threadId = String(params.threadId ?? "");
  if (method === "initialize") {
    send({
      id,
      result: { userAgent: "fake", codexHome: home, platformOs: "test" },
    });
  } else if (handleAccount(id, method)) {
    return;
  } else if (method === "thread/start") {
    send({ id, result: { thread: { id: `th-${id}` } } });
  } else if (method === "thread/resume") {
    if (threadId.startsWith("th-"))
      send({ id, result: { thread: { id: threadId } } });
    else send({ id, error: { code: -1, message: "no such thread" } });
  } else if (method === "turn/start") {
    send({ id, result: { turn: { id: `tu-${id}` } } });
    void play(threadId, `tu-${id}`);
  } else if (method === "turn/interrupt") {
    send({ id, result: {} });
    interrupts.get(threadId)?.();
  } else {
    send({ id, error: { code: -1, message: `unknown ${method}` } });
  }
}

createInterface({ input: process.stdin }).on("line", (line) => {
  appendFileSync(join(home, "fake-log.jsonl"), `${line}\n`);
  const parsed = message.parse(JSON.parse(line));
  if (parsed.method && parsed.id !== undefined) {
    handle(parsed.id, parsed.method, parsed.params ?? {});
  } else if (parsed.id !== undefined) {
    waiting.get(parsed.id)?.(parsed.result);
  }
});
