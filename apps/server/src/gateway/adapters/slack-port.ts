import type { GatewayFile } from "../types.ts";

export type SlackInboundFile = {
  name: string;
  mimeType?: string | undefined;
  size?: number | undefined;
  url: string;
};

export type SlackEventUpdate = {
  kind: "app_mention" | "message";
  channelId: string;
  channelType?: string | undefined;
  userId?: string | undefined;
  userLabel?: string | undefined;
  text: string;
  ts: string;
  threadTs?: string | undefined;
  botId?: string | undefined;
  subtype?: string | undefined;
  files?: SlackInboundFile[] | undefined;
};

export type SlackActionUpdate = {
  actionId: string;
  value: string;
  channelId: string;
  threadTs?: string | undefined;
  userId: string;
  userLabel?: string | undefined;
  ack(): Promise<void>;
};

export type SlackCommandUpdate = {
  command: string;
  text: string;
  channelId: string;
  userId: string;
  userLabel?: string | undefined;
  triggerId?: string | undefined;
  ack(): Promise<void>;
};

export type SlackButton = {
  text: string;
  actionId: string;
  value: string;
  style: "primary" | "danger";
};

export type SlackPostMessage = {
  channelId: string;
  text: string;
  threadTs?: string | undefined;
};

export type SlackPostApproval = {
  channelId: string;
  summary: string;
  buttons: SlackButton[];
  threadTs?: string | undefined;
};

export type SlackPostFile = {
  channelId: string;
  file: GatewayFile;
  threadTs?: string | undefined;
};

export type SlackPort = {
  onEvent(handler: (update: SlackEventUpdate) => void): void;
  onAction(handler: (update: SlackActionUpdate) => void): void;
  onCommand(handler: (update: SlackCommandUpdate) => void): void;
  onError(handler: (error: unknown) => void): void;
  start(): Promise<string | undefined>;
  stop(): Promise<void>;
  postMessage(message: SlackPostMessage): Promise<void>;
  postApproval(prompt: SlackPostApproval): Promise<void>;
  postFile(post: SlackPostFile): Promise<void>;
  downloadFile(url: string): Promise<Uint8Array>;
};

export { createDefaultSlackPort } from "./slack-socket.ts";
