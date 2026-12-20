/** The Gateway's text commands; their names stay English identifiers. */
export const gatewayCommandNames = [
  "new",
  "sessions",
  "resume",
  "stop",
  "agent",
  "status",
  "limits",
  "help",
] as const;
export type GatewayCommandName = (typeof gatewayCommandNames)[number];

/** Native Slack slash command for each Gateway command. `/status` is reserved by Slack. */
export const gatewaySlackCommands: Record<GatewayCommandName, string> = {
  new: "/new",
  sessions: "/sessions",
  resume: "/resume",
  stop: "/stop",
  agent: "/agent",
  status: "/felis-status",
  limits: "/limits",
  help: "/help",
};

const slackScopes = [
  "app_mentions:read",
  "channels:history",
  "chat:write",
  "commands",
  "files:read",
  "files:write",
  "im:history",
  "im:read",
  "im:write",
  "groups:history",
  "mpim:history",
  "reactions:write",
] as const;

const slackBotEvents = [
  "app_mention",
  "message.channels",
  "message.groups",
  "message.im",
  "message.mpim",
] as const;

const slackUsageHints: Partial<Record<GatewayCommandName, string>> = {
  agent: "/agent <handle>",
  resume: "/resume <id>",
};

function slashCommandLines(
  descriptions: Record<GatewayCommandName, string>,
): string[] {
  const lines: string[] = [];
  for (const name of gatewayCommandNames) {
    const description = descriptions[name];
    lines.push(`    - command: ${gatewaySlackCommands[name]}`);
    lines.push(`      description: ${JSON.stringify(description)}`);
    lines.push("      should_escape: false");
    const hint = slackUsageHints[name];
    if (hint !== undefined) {
      lines.push(`      usage_hint: ${JSON.stringify(hint)}`);
    }
  }
  return lines;
}

/**
 * The ready-to-paste Slack app manifest (Socket Mode, D-285). The commands'
 * descriptions come from the reader's translation catalog.
 */
export function gatewaySlackManifest(
  descriptions: Record<GatewayCommandName, string>,
  appName = "felis",
): string {
  const name =
    appName
      .replace(/[\r\n]+/g, " ")
      .trim()
      .slice(0, 40) || "felis";
  const quoted = JSON.stringify(name);
  return [
    "display_information:",
    `  name: ${quoted}`,
    "features:",
    "  bot_user:",
    `    display_name: ${quoted}`,
    "    always_online: true",
    "  slash_commands:",
    ...slashCommandLines(descriptions),
    "oauth_config:",
    "  scopes:",
    "    bot:",
    ...slackScopes.map((scope) => `      - ${scope}`),
    "settings:",
    "  event_subscriptions:",
    "    bot_events:",
    ...slackBotEvents.map((event) => `      - ${event}`),
    "  interactivity:",
    "    is_enabled: true",
    "  socket_mode_enabled: true",
    "  org_deploy_enabled: false",
    "  token_rotation_enabled: false",
    "",
  ].join("\n");
}
