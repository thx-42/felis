const entities: Record<string, string> = {
  "&lt;": "<",
  "&gt;": ">",
  "&amp;": "&",
};

/** One `<…>` piece of Slack's message format, as felis reads it. */
function slackToken(inner: string): string {
  const [target = "", label] = inner.split("|", 2);
  // A user stays `<@id>`: felis names them by the member the account is linked to.
  if (target.startsWith("@")) return `<${target}>`;
  if (target.startsWith("#")) return `#${label ?? target.slice(1)}`;
  if (target.startsWith("!subteam^")) return label ?? "@team";
  if (target.startsWith("!date^")) return label ?? "";
  if (target.startsWith("!")) return `@${target.slice(1)}`;
  const address = target.replace(/^mailto:/, "");
  if (label === undefined || label === address) return address;
  return `${label} (${address})`;
}

/** A Slack message as felis reads it: links, channels and escapes undone. */
export function slackText(text: string): string {
  return text
    .replace(/<([^<>]+)>/g, (_, inner: string) => slackToken(inner))
    .replace(/&(?:lt|gt|amp);/g, (entity) => entities[entity] ?? entity);
}
