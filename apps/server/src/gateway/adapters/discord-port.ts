import {
  ActionRowBuilder,
  ApplicationCommandOptionType,
  type ApplicationCommandStringOptionData,
  ButtonBuilder,
  type ButtonInteraction,
  ButtonStyle,
  type ChatInputApplicationCommandData,
  type ChatInputCommandInteraction,
  Client,
  Events,
  GatewayIntentBits,
  type LocalizationMap,
  type Message,
  MessageFlags,
  Partials,
} from "discord.js";
import { AppError } from "../../errors.ts";

export type DiscordInboundUpdate = {
  messageId: string;
  channelId: string;
  guildId: string | null;
  isThread: boolean;
  parentId?: string | undefined;
  authorId: string;
  authorIsBot: boolean;
  authorLabel?: string | undefined;
  content: string;
  mentionedUserIds: string[];
  createdTimestamp: number;
};

export type DiscordInteractionUpdate = {
  customId: string;
  userId: string;
  userLabel?: string | undefined;
  chatId: string;
  threadId?: string | undefined;
  defer(): Promise<void>;
};

export type DiscordCommandUpdate = {
  interactionId: string;
  commandName: string;
  handle?: string | undefined;
  chatId: string;
  threadId?: string | undefined;
  guildId: string | null;
  userId: string;
  userLabel?: string | undefined;
  defer(): Promise<void>;
};

export type DiscordCommandOption = {
  name: string;
  description: string;
  descriptionLocalizations?: Record<string, string> | undefined;
  type: "string";
  required?: boolean | undefined;
};

export type DiscordCommand = {
  name: string;
  description: string;
  descriptionLocalizations?: Record<string, string> | undefined;
  options?: readonly DiscordCommandOption[] | undefined;
};

export type DiscordButton = {
  label: string;
  customId: string;
  style: "primary" | "secondary";
};

export type DiscordPort = {
  onMessage(handler: (update: DiscordInboundUpdate) => void): void;
  onInteraction(handler: (update: DiscordInteractionUpdate) => void): void;
  onCommand(handler: (update: DiscordCommandUpdate) => void): void;
  onError(handler: (error: unknown) => void): void;
  login(token: string): Promise<void>;
  setCommands(commands: readonly DiscordCommand[]): Promise<void>;
  destroy(): Promise<void>;
  getBotUserId(): string | undefined;
  sendMessage(
    channelId: string,
    text: string,
    buttons?: DiscordButton[],
  ): Promise<void>;
  sendTyping(channelId: string): Promise<void>;
};

type DiscordHandlers = {
  message?: ((update: DiscordInboundUpdate) => void) | undefined;
  interaction?: ((update: DiscordInteractionUpdate) => void) | undefined;
  command?: ((update: DiscordCommandUpdate) => void) | undefined;
  error?: ((error: unknown) => void) | undefined;
};

function unavailable(): AppError {
  return new AppError("GATEWAY_CHANNEL_UNAVAILABLE", "common:errors.internal");
}

function messageUpdate(message: Message): DiscordInboundUpdate {
  const channel = message.channel;
  const inThread = channel.isThread();
  return {
    messageId: message.id,
    channelId: channel.id,
    guildId: message.guildId ?? null,
    isThread: inThread,
    parentId: inThread ? (channel.parentId ?? undefined) : undefined,
    authorId: message.author.id,
    authorIsBot: message.author.bot,
    authorLabel: message.author.globalName ?? message.author.username,
    content: message.content,
    mentionedUserIds: Array.from(message.mentions.users.keys()),
    createdTimestamp: message.createdTimestamp,
  };
}

function interactionUpdate(
  interaction: ButtonInteraction,
): DiscordInteractionUpdate {
  const channel = interaction.channel;
  let chatId = interaction.channelId;
  let threadId: string | undefined;
  if (channel?.isThread()) {
    threadId = channel.id;
    chatId = channel.parentId ?? channel.id;
  }
  return {
    customId: interaction.customId,
    userId: interaction.user.id,
    userLabel: interaction.user.globalName ?? interaction.user.username,
    chatId,
    threadId,
    async defer() {
      await interaction.deferUpdate();
    },
  };
}

function commandInteractionUpdate(
  interaction: ChatInputCommandInteraction,
): DiscordCommandUpdate {
  const channel = interaction.channel;
  let chatId = interaction.channelId;
  let threadId: string | undefined;
  if (channel?.isThread()) {
    threadId = channel.id;
    chatId = channel.parentId ?? channel.id;
  }
  return {
    interactionId: interaction.id,
    commandName: interaction.commandName,
    handle: interaction.options.getString("handle") ?? undefined,
    chatId,
    threadId,
    guildId: interaction.guildId ?? null,
    userId: interaction.user.id,
    userLabel: interaction.user.globalName ?? interaction.user.username,
    async defer() {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await interaction.deleteReply();
    },
  };
}

function registerHandlers(client: Client, handlers: DiscordHandlers): void {
  client.on(Events.MessageCreate, (message) => {
    handlers.message?.(messageUpdate(message));
  });
  client.on(Events.InteractionCreate, (interaction) => {
    if (interaction.isButton()) {
      handlers.interaction?.(interactionUpdate(interaction));
      return;
    }
    if (interaction.isChatInputCommand()) {
      handlers.command?.(commandInteractionUpdate(interaction));
    }
  });
  client.on(Events.Error, (error) => {
    handlers.error?.(error);
  });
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

async function sendMessage(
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

async function sendTyping(client: Client, channelId: string): Promise<void> {
  const channel = await sendableChannel(client, channelId);
  await channel.sendTyping();
}

function optionData(
  option: DiscordCommandOption,
): ApplicationCommandStringOptionData {
  return {
    type: ApplicationCommandOptionType.String,
    name: option.name,
    description: option.description,
    ...(option.descriptionLocalizations === undefined
      ? {}
      : {
          descriptionLocalizations:
            option.descriptionLocalizations as LocalizationMap,
        }),
    ...(option.required === undefined ? {} : { required: option.required }),
  };
}

function commandData(command: DiscordCommand): ChatInputApplicationCommandData {
  return {
    name: command.name,
    description: command.description,
    ...(command.descriptionLocalizations === undefined
      ? {}
      : {
          descriptionLocalizations:
            command.descriptionLocalizations as LocalizationMap,
        }),
    ...(command.options === undefined
      ? {}
      : { options: command.options.map(optionData) }),
  };
}

export function createDefaultDiscordPort(): DiscordPort {
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.DirectMessages,
      GatewayIntentBits.MessageContent,
    ],
    partials: [Partials.Channel],
  });
  const handlers: DiscordHandlers = {};
  registerHandlers(client, handlers);
  return {
    onMessage(handler) {
      handlers.message = handler;
    },
    onInteraction(handler) {
      handlers.interaction = handler;
    },
    onCommand(handler) {
      handlers.command = handler;
    },
    onError(handler) {
      handlers.error = handler;
    },
    async login(token) {
      await client.login(token);
    },
    async setCommands(commands) {
      const application = client.application;
      if (!application) throw unavailable();
      await application.commands.set(commands.map(commandData));
    },
    destroy: () => client.destroy(),
    getBotUserId: () => client.user?.id,
    sendMessage: (channelId, text, buttons) =>
      sendMessage(client, channelId, text, buttons),
    sendTyping: (channelId) => sendTyping(client, channelId),
  };
}
