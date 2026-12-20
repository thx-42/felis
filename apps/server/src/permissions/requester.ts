import { AsyncLocalStorage } from "node:async_hooks";
import type { ForThem, ForThemAnswer, Locale } from "@felis/shared";
import { translate } from "../i18n/i18n.ts";
import type { AgentAction } from "./actions.ts";

/**
 * Who an agent works for in a run, and what their roles let agents do for them
 * (D-297). "owner" for the workspace's owner: everything, as before.
 */
export type Requester = { memberId: string; forThem: ForThem | "owner" };

type Line = Exclude<keyof ForThem, "talk" | "docScope" | "decide">;

/** The role line each action falls under; an action not here is not limited. */
const lineOf: Partial<Record<AgentAction, Line>> = {
  "session.read": "others",
  "library.write": "create",
  "card.write": "create",
  "artifact.write": "create",
  "skill.write": "create",
  "computer.send": "receive",
  "library.delete": "delete",
  "mail.send": "mailsend",
  "event.read": "calendar",
  "event.create": "calendar",
  "event.delete": "calendar",
  "web.search": "web",
  "web.fetch": "web",
  "computer.read": "computer",
  "computer.write": "computer",
  "computer.exec": "computer",
  "computer.host": "computer",
  "project.read": "computer",
  "project.write": "computer",
  "project.exec": "computer",
  "project.push": "computer",
  "task.delegate": "computer",
  "secret.list": "vault",
  "agent.create": "manage",
  "agent.update": "manage",
  "agent.retire": "manage",
  "agent.propose": "manage",
  "role.give": "manage",
  "workspace.propose": "manage",
  "mcp.propose": "manage",
};

const verdictOf = { y: "allow", a: "ask", n: "deny" } as const;
export type RoleVerdict = (typeof verdictOf)[ForThemAnswer];

const scope = new AsyncLocalStorage<Requester | undefined>();

/** Runs a turn for this requester: every authorize() inside it sees them. */
export function forRequester<T>(
  requester: Requester | undefined,
  run: () => T,
) {
  return scope.run(requester, run);
}

/** The requester of the turn running now, if a human asked for it. */
export const currentRequester = (): Requester | undefined => scope.getStore();

type Asked = {
  action: string;
  mcp?: { readOnly: boolean } | undefined;
  requester?: Requester | undefined;
};

/**
 * What the requester's roles say of an action: a server's tool that changes
 * something acts outside, as sending a document does. Without a requester, or
 * for the owner, nothing more is asked.
 */
export function roleVerdict(asked: Asked): RoleVerdict {
  const requester = asked.requester ?? currentRequester();
  if (!requester || requester.forThem === "owner") return "allow";
  const { forThem } = requester;
  // "Only theirs" is a filter, applied by the library tools (doc-scope.ts):
  // the action itself is allowed, then each document is checked (D-297).
  if (asked.action === "library.read") return "allow";
  if (asked.action === "mcp.call") {
    return asked.mcp?.readOnly === false ? verdictOf[forThem.send] : "allow";
  }
  const line = lineOf[asked.action as AgentAction];
  if (!line) return "allow";
  const said = verdictOf[forThem[line]];
  // A delegation cannot wait for a yes and start later: it needs the turn.
  return asked.action === "task.delegate" && said === "ask" ? "deny" : said;
}

/** May the requester talk to the agent at all. */
export const mayTalk = (requester: Requester | undefined): boolean =>
  !requester || requester.forThem === "owner" || requester.forThem.talk === "y";

/**
 * What a refused tool tells the agent: the requester's role when it is the
 * reason, so that the agent explains it to them; otherwise the rule.
 */
export function refusalText(locale: Locale, asked: Asked): string {
  const said = roleVerdict(asked);
  if (said === "deny") return translate(locale, "runs:model.refusedByRole");
  if (said === "ask") return translate(locale, "runs:model.roleNeedsYes");
  return translate(locale, "runs:model.refusedByRule");
}

/**
 * What a journaled call keeps of the requester's role: a yes it waits for that
 * only the workspace's owner gives, or why it was refused.
 */
export function roleNote(
  locale: Locale,
  asked: Asked,
  verdict: "allow" | "ask" | "deny",
): { askFrom?: "role"; refusal?: string } {
  const said = roleVerdict(asked);
  if (verdict === "ask" && said === "ask") return { askFrom: "role" };
  if (verdict === "deny" && said === "deny") {
    return { refusal: translate(locale, "runs:model.refusedByRole") };
  }
  return {};
}
