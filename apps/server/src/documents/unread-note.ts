/** Tells the reader what the file holds that its text does not. */
export function unreadNote(unread: string[]): string {
  return `[unread: ${unread.join("; ")}]`;
}
