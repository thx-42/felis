import {
  type GatewayCommandName,
  gatewayCommandNames,
  type Locale,
  locales,
} from "@felis/shared";
import { translate } from "../../i18n/i18n.ts";
import type { DiscordCommand, DiscordCommandOption } from "./discord-port.ts";
import type { TelegramCommand } from "./telegram-port.ts";

const discordLocales: Partial<Record<Locale, string>> = {
  fr: "fr",
  es: "es-ES",
  de: "de",
  ja: "ja",
  zh: "zh-CN",
};

function description(locale: Locale, name: GatewayCommandName): string {
  return translate(locale, `gateway:commands.descriptions.${name}`);
}

function agentHandleDescription(locale: Locale): string {
  return translate(locale, "gateway:commands.descriptions.agentHandle");
}

function discordLocalizations(
  text: (locale: Locale) => string,
): Record<string, string> {
  const localizations: Record<string, string> = {};
  for (const locale of locales) {
    const code = discordLocales[locale];
    if (code !== undefined) localizations[code] = text(locale);
  }
  return localizations;
}

function agentOption(): DiscordCommandOption {
  return {
    name: "handle",
    description: agentHandleDescription("en"),
    descriptionLocalizations: discordLocalizations(agentHandleDescription),
    type: "string",
    required: true,
  };
}

export function telegramCommands(locale: Locale): TelegramCommand[] {
  return gatewayCommandNames.map((name) => ({
    command: name,
    description: description(locale, name),
  }));
}

export function discordCommands(): DiscordCommand[] {
  return gatewayCommandNames.map((name) => ({
    name,
    description: description("en", name),
    descriptionLocalizations: discordLocalizations((locale) =>
      description(locale, name),
    ),
    options: name === "agent" ? [agentOption()] : undefined,
  }));
}
