import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Writable } from "node:stream";
import {
  client,
  type McpServer,
  methods,
  ndJsonStream,
  PROTOCOL_VERSION,
} from "@agentclientprotocol/sdk";
import type { RunUsage } from "@felis/shared";
import { z } from "zod";
import { type OpencodeCli, opencodeEnv } from "./cli.ts";

/** The usage is still a draft of the protocol: read when it is there. */
const answeredSchema = z.object({
  usage: z.object({ inputTokens: z.number(), outputTokens: z.number() }),
});

/** Our tools' server: OpenCode names each of them `felis_<name>`. */
export const opencodeServerName = "felis";

export type OpencodeTurn = {
  cli: OpencodeCli;
  model: string;
  instructions: string;
  text: string;
  images?: { mediaType: string; data: Uint8Array }[] | undefined;
  /** Where our tools are served; without it, the model has none. */
  tools?: { url: string; token: string } | undefined;
  signal: AbortSignal;
  onText(delta: string, messageId: string | undefined): void;
};

/**
 * OpenCode's own tools (shell, files, web) never run here: all are denied, so
 * the model does not even see them. Ours alone are allowed.
 */
export function opencodeConfig(turn: {
  model: string;
  instructions: string;
  tools?: unknown;
}) {
  const allowed = turn.tools ? { [`${opencodeServerName}_*`]: "allow" } : {};
  return {
    autoupdate: false,
    share: "disabled",
    model: `opencode/${turn.model}`,
    default_agent: opencodeServerName,
    // A tool may wait for a human's approval: a day at most.
    experimental: { mcp_timeout: 24 * 3_600_000 },
    agent: {
      // OpenCode would spend a request naming each conversation.
      title: { disable: true },
      [opencodeServerName]: {
        mode: "primary",
        prompt: turn.instructions,
        permission: { "*": "deny", ...allowed },
      },
    },
  };
}

function serversOf(tools: OpencodeTurn["tools"]): McpServer[] {
  if (!tools) return [];
  return [
    {
      type: "http",
      name: opencodeServerName,
      url: tools.url,
      headers: [{ name: "Authorization", value: `Bearer ${tools.token}` }],
    },
  ];
}

function start(command: string[], home: string, turn: OpencodeTurn) {
  const [file = "", ...args] = command;
  const child = spawn(file, [...args, "acp"], {
    cwd: join(home, "work"),
    detached: true,
    env: {
      ...opencodeEnv(home),
      OPENCODE_CONFIG_CONTENT: JSON.stringify(opencodeConfig(turn)),
    },
    stdio: ["pipe", "pipe", "ignore"],
  });
  const exited = new Promise<void>((resolve) => {
    child.once("exit", () => resolve());
    child.once("error", () => resolve());
  });
  // Writing to a program that just died: its end is told by the connection.
  child.stdin.on("error", () => undefined);
  const stop = async () => {
    if (child.pid !== undefined && child.exitCode === null) {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      }
    }
    await exited;
  };
  return { child, stop };
}

/**
 * One turn of the official OpenCode, over the Agent Client Protocol it offers
 * to other programs. It lives in a folder of its own, erased after the turn.
 */
export async function runOpencodeTurn(turn: OpencodeTurn): Promise<RunUsage> {
  const command = await turn.cli.command();
  turn.signal.throwIfAborted();
  const home = await mkdtemp(join(tmpdir(), "felis-opencode-"));
  await mkdir(join(home, "work"));
  const { child, stop } = start(command, home, turn);
  const kill = () => void stop();
  turn.signal.addEventListener("abort", kill, { once: true });
  try {
    const stream = ndJsonStream(
      Writable.toWeb(child.stdin),
      Readable.toWeb(child.stdout) as ReadableStream<Uint8Array>,
    );
    return await client({ name: "felis" })
      .onNotification(methods.client.session.update, ({ params }) => {
        const { update } = params;
        if (
          update.sessionUpdate === "agent_message_chunk" &&
          update.content.type === "text"
        ) {
          turn.onText(update.content.text, update.messageId ?? undefined);
        }
      })
      // Nothing it may ask is allowed: our tools need no permission from it.
      .onRequest(methods.client.session.requestPermission, () => ({
        outcome: { outcome: "cancelled" as const },
      }))
      .connectWith(stream, async (agent) => {
        await agent.request(methods.agent.initialize, {
          protocolVersion: PROTOCOL_VERSION,
          clientInfo: { name: "felis", version: "1" },
          clientCapabilities: {},
        });
        const { sessionId } = await agent.request(methods.agent.session.new, {
          cwd: join(home, "work"),
          mcpServers: serversOf(turn.tools),
        });
        const answered = await agent.request(methods.agent.session.prompt, {
          sessionId,
          prompt: [
            { type: "text", text: turn.text },
            ...(turn.images ?? []).map((image) => ({
              type: "image" as const,
              mimeType: image.mediaType,
              data: Buffer.from(image.data).toString("base64"),
            })),
          ],
        });
        const { inputTokens = 0, outputTokens = 0 } =
          answeredSchema.safeParse(answered).data?.usage ?? {};
        return { inputTokens, outputTokens };
      });
  } finally {
    turn.signal.removeEventListener("abort", kill);
    await stop();
    await rm(home, { recursive: true, force: true });
  }
}
