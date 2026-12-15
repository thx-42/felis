import { APICallError } from "ai";
import { afterEach, expect, test } from "vitest";
import type { MacScreen } from "../mac/mac-screen.ts";
import { cleanUp, post, server, setUp, state } from "./testing-delegation.ts";

afterEach(cleanUp);

test("sends the model the picture of its screen, and asks before a click", async () => {
  const { threadId, computers, script } = await setUp(
    [
      { tool: { name: "screen_screenshot", input: {} } },
      { tool: { name: "screen_click", input: { x: 1, y: 2 } } },
    ],
    "ask",
  );
  // No display here: the commands succeed, and the picture is this text.
  computers.exec = async () => done;
  computers.readFile = async () => ({ content: "UElDVA==", truncated: false });
  await post(threadId, "Regarde ton écran, puis clique.");
  await server.runs.idle();
  expect((await state(threadId)).toolCalls).toMatchObject([
    { toolName: "screen_screenshot", status: "done" },
    { toolName: "screen_click", status: "pending", summary: "1,2" },
  ]);
  expect(script().prompts[0]).not.toContain("UElDVA==");
  expect(script().prompts[1]).toContain("UElDVA==");
});

const done = {
  exitCode: 0,
  stdout: "1280x800",
  stderr: "",
  truncated: false,
  timedOut: false,
  durationMs: 1,
};

test("a mac_screenshot reaches the model as a picture", async () => {
  const mac: MacScreen = {
    available: () => true,
    start: async () => ({ granted: true, app: null }),
    stop: async () => undefined,
    screenshot: async () => ({ width: 1, height: 1, png: "UElDVA==" }),
    act: async () => undefined,
    turnEnded: () => undefined,
  };
  const { threadId, script } = await setUp(
    [{ tool: { name: "mac_screenshot", input: {} } }, { text: "Vu." }],
    undefined,
    mac,
  );
  await post(threadId, "Regarde le Mac.");
  await server.runs.idle();
  expect((await state(threadId)).toolCalls).toMatchObject([
    { toolName: "mac_screenshot", status: "done" },
  ]);
  expect(script().prompts[0]).not.toContain("UElDVA==");
  expect(script().prompts[1]).toContain("UElDVA==");
});

test("a second screenshot still lists windows without retrying refused images", async () => {
  const shot = { tool: { name: "screen_screenshot", input: {} } };
  const { threadId, computers, script } = await setUp([
    shot,
    shot,
    { text: "Fini." },
  ]);
  computers.exec = async () => done;
  computers.readFile = async () => ({ content: "UElDVA==", truncated: false });
  const { model, prompts } = script();
  const stream = model.doStream.bind(model);
  let refused = 0;
  model.doStream = async (options) => {
    if (JSON.stringify(options.prompt).includes("UElDVA==")) {
      refused++;
      throw new APICallError({
        message: "image input is not supported",
        url: "https://example.test/v1/chat/completions",
        requestBodyValues: {},
        statusCode: 400,
      });
    }
    return stream(options);
  };
  await post(threadId, "Regarde deux fois.");
  await server.runs.idle();
  expect(refused).toBe(1);
  expect(prompts.at(-1)?.match(/1280x800/g)).toHaveLength(2);
  expect((await state(threadId)).messages.at(-1)?.bodyMd).toBe("Fini.");
});
