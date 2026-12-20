import type {
  SlackActionUpdate,
  SlackCommandUpdate,
  SlackEventUpdate,
  SlackPort,
  SlackPostApproval,
  SlackPostFile,
  SlackPostMessage,
} from "./slack-port.ts";

export function fakeSlack(botUserId = "UBOT") {
  let onEvent: ((update: SlackEventUpdate) => void) | undefined;
  let onAction: ((update: SlackActionUpdate) => void) | undefined;
  let onCommand: ((update: SlackCommandUpdate) => void) | undefined;
  let onError: ((error: unknown) => void) | undefined;
  const fake = {
    started: false,
    stopped: false,
    sent: [] as SlackPostMessage[],
    approvals: [] as SlackPostApproval[],
    files: [] as SlackPostFile[],
    downloads: [] as string[],
    downloadBytes: {} as Record<string, Uint8Array>,
    port: {
      onEvent(handler: (update: SlackEventUpdate) => void) {
        onEvent = handler;
      },
      onAction(handler: (update: SlackActionUpdate) => void) {
        onAction = handler;
      },
      onCommand(handler: (update: SlackCommandUpdate) => void) {
        onCommand = handler;
      },
      onError(handler: (error: unknown) => void) {
        onError = handler;
      },
      async start(): Promise<string | undefined> {
        fake.started = true;
        return botUserId;
      },
      async stop(): Promise<void> {
        fake.stopped = true;
      },
      async postMessage(message: SlackPostMessage): Promise<void> {
        fake.sent.push(message);
      },
      async postApproval(prompt: SlackPostApproval): Promise<void> {
        fake.approvals.push(prompt);
      },
      async postFile(post: SlackPostFile): Promise<void> {
        fake.files.push(post);
      },
      async downloadFile(url: string): Promise<Uint8Array> {
        fake.downloads.push(url);
        const bytes = fake.downloadBytes[url];
        if (!bytes) throw new Error(`no fake bytes for ${url}`);
        return bytes;
      },
    } satisfies SlackPort,
    emitEvent(update: SlackEventUpdate) {
      onEvent?.(update);
    },
    emitAction(update: SlackActionUpdate) {
      onAction?.(update);
    },
    emitCommand(update: SlackCommandUpdate) {
      onCommand?.(update);
    },
    emitError(error: unknown) {
      onError?.(error);
    },
  };
  return fake;
}
