import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  type Client,
} from "discord.js";
import { AppError } from "../../errors.ts";
import type { GatewayFile } from "../types.ts";
import type { DiscordButton } from "./discord-port.ts";

export function unavailable(): AppError {
  return new AppError("GATEWAY_CHANNEL_UNAVAILABLE", "common:errors.internal");
}

function buttonRow(buttons: DiscordButton[]): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    ...buttons.map((button) =>
      new ButtonBuilder()
        .setCustomId(button.customId)
        .setLabel(button.label)
        .setStyle(
          button.style === "primary"
            ? ButtonStyle.Primary
            : ButtonStyle.Secondary,
        ),
    ),
  );
}

async function sendableChannel(client: Client, channelId: string) {
  const channel = await client.channels.fetch(channelId);
  if (!channel?.isSendable()) throw unavailable();
  return channel;
}

export async function sendMessage(
  client: Client,
  channelId: string,
  text: string,
  buttons?: DiscordButton[],
): Promise<void> {
  const channel = await sendableChannel(client, channelId);
  if (!buttons || buttons.length === 0) {
    await channel.send({ content: text });
    return;
  }
  await channel.send({ content: text, components: [buttonRow(buttons)] });
}

export async function sendTyping(
  client: Client,
  channelId: string,
): Promise<void> {
  const channel = await sendableChannel(client, channelId);
  await channel.sendTyping();
}

export async function sendFile(
  client: Client,
  channelId: string,
  file: GatewayFile,
): Promise<void> {
  const channel = await sendableChannel(client, channelId);
  await channel.send({
    files: [new AttachmentBuilder(file.bytes, { name: file.name })],
  });
}

export async function downloadDiscordFile(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new AppError("GATEWAY_DOWNLOAD_FAILED", "common:errors.internal", {
      cause: new Error(`Discord file download responded ${response.status}`),
    });
  }
  return new Uint8Array(await response.arrayBuffer());
}
