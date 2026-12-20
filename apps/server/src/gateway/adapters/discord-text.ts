/**
 * A Discord message as felis reads it. User mentions stay `<@id>`, to be named
 * by the member the account is linked to; channels, roles and custom emoji
 * read as what Discord shows.
 */
export function discordText(
  content: string,
  names: { channels: Map<string, string>; roles: Map<string, string> },
): string {
  return content
    .replace(/<@!(\d+)>/g, "<@$1>")
    .replace(/<@&(\d+)>/g, (token, id: string) => {
      const role = names.roles.get(id);
      return role === undefined ? token : `@${role}`;
    })
    .replace(/<#(\d+)>/g, (token, id: string) => {
      const channel = names.channels.get(id);
      return channel === undefined ? token : `#${channel}`;
    })
    .replace(/<a?:(\w+):\d+>/g, ":$1:");
}
