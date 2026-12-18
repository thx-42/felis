import type { GatewayCommand } from "./commands.ts";

const allowWords = new Set([
  "oui",
  "yes",
  "ok",
  "accept",
  "autoriser",
  "ja",
  "sí",
  "si",
  "はい",
  "是",
  "允许",
  "同意",
]);
const denyWords = new Set([
  "non",
  "no",
  "refuse",
  "refuser",
  "deny",
  "nein",
  "いいえ",
  "否",
  "拒绝",
]);

/** Text answers a human may send instead of a native button. */
export function parseApprovalReply(text: string): boolean | undefined {
  const word = text
    .trim()
    .toLowerCase()
    .replace(/[.!?…]+$/u, "");
  if (allowWords.has(word)) return true;
  if (denyWords.has(word)) return false;
  return undefined;
}

/** Reads a slash command, ignoring a bot handle after the command name. */
export function parseCommand(text: string): GatewayCommand | undefined {
  const trimmed = text.trim();
  if (!trimmed.startsWith("/")) return undefined;
  const token = (trimmed.split(/\s+/)[0] ?? "").replace(/@.*$/, "");
  const rest = trimmed.slice((trimmed.split(/\s+/)[0] ?? "").length).trim();
  switch (token.toLowerCase()) {
    case "/sessions":
      return { kind: "sessions" };
    case "/resume":
      return {
        kind: "resume",
        number: /^[1-9]\d*$/.test(rest) ? Number(rest) : 0,
      };
    case "/new":
      return { kind: "new" };
    case "/stop":
      return { kind: "stop" };
    case "/status":
      return { kind: "status" };
    case "/limits":
      return { kind: "limits" };
    case "/help":
      return { kind: "help" };
    case "/agent":
      return {
        kind: "agent",
        handle: (rest.split(/\s+/)[0] ?? "").replace(/^@/, "").toLowerCase(),
      };
    default:
      return { kind: "unknown" };
  }
}
