const plain = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** The agent's words without the question, which shows in a box of its own. */
export function proseWithout(body: string, question: string): string {
  const asked = plain(question);
  return body
    .split(/\n{2,}/)
    .filter((paragraph) => plain(paragraph) !== asked)
    .join("\n\n");
}
