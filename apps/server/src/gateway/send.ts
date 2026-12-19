import type {
  GatewayAdapter,
  GatewayOutboundMessage,
  GatewayTarget,
} from "./types.ts";

export function sendTo(
  adapter: GatewayAdapter,
  target: GatewayTarget,
  bodyText: string,
): Promise<void> {
  const message: GatewayOutboundMessage = {
    externalChatId: target.externalChatId,
    externalThreadId: target.externalThreadId ?? "",
    bodyText,
  };
  return adapter.send(message);
}

export function sendToChat(
  adapter: GatewayAdapter,
  chat: { externalChatId: string; externalThreadId: string },
  body: string,
): Promise<void> {
  return sendTo(
    adapter,
    {
      externalChatId: chat.externalChatId,
      externalThreadId: chat.externalThreadId,
    },
    body,
  );
}
