import { expect, vi } from "vitest";
import { createTelegramAdapter } from "../telegram.ts";
import { createTestContext } from "../testing.ts";
import { fakeTelegram } from "../testing-ports.ts";
import { streamingAdapter } from "./telegram.ts";

export async function telegramPollingRetryCase(): Promise<void> {
  const made = await createTestContext({
    network: "telegram",
    secrets: { botToken: "tg-token" },
  });
  const fake = fakeTelegram();
  let attempts = 0;
  const port = {
    ...fake.port,
    async startPolling(onUsername: (username: string | undefined) => void) {
      attempts += 1;
      if (attempts === 1) throw new Error("temporary network failure");
      await fake.port.startPolling(onUsername);
    },
  };
  const adapter = createTelegramAdapter(made.context, {
    createPort: () => port,
  });
  vi.useFakeTimers();
  try {
    await adapter.start();
    expect(attempts).toBe(1);
    expect(fake.polling).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(attempts).toBe(2);
    expect(fake.polling).toBe(true);
  } finally {
    vi.useRealTimers();
  }
  await adapter.stop();
}

export async function telegramStreamingRaceCase(): Promise<void> {
  const fake = fakeTelegram({ supportsDrafts: false });
  const { sendMessage } = fake.port;
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  fake.port.sendMessage = async (...args) => {
    await held;
    return sendMessage(...args);
  };
  const { adapter } = await streamingAdapter(fake);
  const stream = { externalChatId: "2002", streamId: "s-race" };
  const update = adapter.streamReply({ ...stream, bodyText: "Bonjour" });
  const finish = adapter.finishStream({ ...stream, bodyText: "Bonjour à toi" });
  release();
  await Promise.all([update, finish]);
  expect(fake.sent.map((one) => one.text)).toEqual(["Bonjour"]);
  expect(fake.edits.at(-1)?.text).toBe("Bonjour à toi");
}
