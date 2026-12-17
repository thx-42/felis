import { oneLine } from "@felis/shared";
/** The characters that open the menu in the input (D-048 to D-050). */
export type TriggerChar = "/" | "@" | "#" | "$";

export type Trigger = {
  char: TriggerChar;
  /** What follows the character, up to the caret. */
  query: string;
  /** Where the character is in the text. */
  start: number;
};

const chars = new Set<string>(["/", "@", "#", "$"]);

/**
 * The word being typed at the caret, when it starts with a trigger character.
 * A command (/) only counts at the start of the message.
 */
export function findTrigger(text: string, caret: number): Trigger | undefined {
  const before = text.slice(0, caret);
  const start = Math.max(
    before.lastIndexOf(" "),
    before.lastIndexOf("\n"),
    before.lastIndexOf("\t"),
  );
  const word = before.slice(start + 1);
  const char = word[0];
  if (char === undefined || !chars.has(char)) return undefined;
  if (char === "/" && start !== -1) return undefined;
  return { char: char as TriggerChar, query: word.slice(1), start: start + 1 };
}

/** The text once the word at the caret is replaced by the chosen token. */
export function applyToken(
  text: string,
  trigger: Trigger,
  caret: number,
  token: string,
): { text: string; caret: number } {
  const head = `${text.slice(0, trigger.start)}${token} `;
  return { text: `${head}${text.slice(caret)}`, caret: head.length };
}

/** Commands handled by felis, not sent to the model as such (D-050). */
export const commands = [
  "new",
  "clear",
  "sessions",
  "summary",
  "rename",
  "temp",
  "plan",
  "goal",
  "usage",
  "stats",
  "devtools",
] as const;

export type SessionCommand = {
  name: "sessions" | "summary" | "rename";
  arg: string;
};

/** What moves between sessions without leaving the keyboard. */
export function sessionCommand(text: string): SessionCommand | undefined {
  const found = /^\/(sessions?|summary|rename)(?:\s+([\s\S]*))?$/.exec(
    text.trim(),
  );
  if (!found) return undefined;
  const name = found[1] === "session" ? "sessions" : found[1];
  const arg = oneLine(found[2] ?? "");
  return { name: name as SessionCommand["name"], arg };
}

export type LocalCommand = "usage" | "stats" | "devtools";

/** A command typed alone that felis answers itself. */
export function localCommand(text: string): LocalCommand | undefined {
  const typed = text.trim();
  if (typed === "/usage") return "usage";
  if (typed === "/stats") return "stats";
  if (typed === "/devtools") return "devtools";
  return undefined;
}

/** `/new` with the name that may follow it. */
export function newThreadCommand(
  text: string,
): { title: string | undefined } | undefined {
  // `/clear` starts afresh: a new session, without a name.
  if (text.trim() === "/clear") return { title: undefined };
  const found = /^\/new(?:\s+([\s\S]*))?$/.exec(text.trim());
  if (!found) return undefined;
  const title = oneLine(found[1] ?? "");
  return { title: title === "" ? undefined : title };
}
