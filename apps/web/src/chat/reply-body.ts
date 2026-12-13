/** What gets sent: the ticked answers, then whatever was typed. */
export function replyBody(picked: string[], text: string): string {
  return [picked.join(", "), text.trim()].filter(Boolean).join("\n\n");
}
