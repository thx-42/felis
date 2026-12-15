import { workspaceSchema } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { provider } from "../db/schema.ts";
import { createSignedInApp } from "./testing.ts";
import { voiceAudioMaxBytes } from "./voice.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

test("refuses an oversized chunked recording without a content-length", async () => {
  server = await createSignedInApp();
  const workspaceId = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  ).id;
  server.db
    .insert(provider)
    .values({
      id: "openai-voice",
      workspaceId,
      preset: "openai",
      name: "voice",
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(workspaceId, "key", "sk-test"),
    })
    .run();
  const chunk = new Uint8Array(1024 * 1024);
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent > voiceAudioMaxBytes + chunk.byteLength) {
        controller.close();
        return;
      }
      sent += chunk.byteLength;
      controller.enqueue(chunk);
    },
  });
  const response = await server.browser.get(
    `/api/workspaces/${workspaceId}/voice/transcribe?providerId=openai-voice&model=whisper-1`,
    {
      method: "POST",
      headers: { "content-type": "audio/wav" },
      body,
      duplex: "half",
    } as RequestInit,
  );
  expect(response.status).toBe(413);
  expect(await response.json()).toMatchObject({ code: "AUDIO_TOO_LARGE" });
});
