import { z } from "zod";

/**
 * What the agents of a workspace may do for the members of a role, when one of
 * them asks (D-297): yes, after someone's yes, or no. Paying is never a plain
 * yes; who may talk to the agent at all is yes or no.
 */
export const forThemAnswers = ["y", "a", "n"] as const;
export const forThemAnswerSchema = z.enum(forThemAnswers);
export type ForThemAnswer = z.infer<typeof forThemAnswerSchema>;

export const docScopes = ["all", "mine"] as const;
export const docScopeSchema = z.enum(docScopes);
export type DocScope = z.infer<typeof docScopeSchema>;

const answer = forThemAnswerSchema;

export const forThemSchema = z.strictObject({
  talk: z.enum(["y", "n"]),
  others: answer,
  docScope: docScopeSchema,
  create: answer,
  receive: answer,
  send: answer,
  delete: answer,
  calendar: answer,
  mailread: answer,
  mailsend: answer,
  remind: answer,
  web: answer,
  computer: answer,
  pay: z.enum(["a", "n"]),
  vault: answer,
  manage: answer,
  /**
   * Who decides an ask (D-298): the first who answers, or all who may decide
   * (one no is enough). Saved before it existed: the first.
   */
  decide: z.enum(["first", "all"]).default("first"),
});
export type ForThem = z.infer<typeof forThemSchema>;

/** The lines answered yes, ask or no, in the order the screen groups them. */
export type ForThemLine = Exclude<keyof ForThem, "docScope" | "decide">;
export const forThemGroups = [
  ["talk", ["talk", "others"]],
  ["documents", ["docScope", "create", "receive", "send", "delete"]],
  ["organisation", ["calendar", "mailread", "mailsend", "remind"]],
  ["actions", ["web", "computer", "pay", "vault"]],
  ["workspace", ["manage"]],
] as const satisfies readonly (readonly [string, readonly (keyof ForThem)[]])[];

const admin: ForThem = {
  talk: "y",
  others: "y",
  docScope: "all",
  create: "y",
  receive: "y",
  send: "y",
  delete: "y",
  calendar: "y",
  mailread: "y",
  mailsend: "y",
  remind: "y",
  web: "y",
  computer: "y",
  pay: "a",
  vault: "a",
  manage: "y",
  decide: "first",
};
const member: ForThem = {
  ...admin,
  others: "n",
  send: "a",
  delete: "a",
  mailsend: "a",
  computer: "n",
  pay: "n",
  vault: "n",
  manage: "n",
};
const reader: ForThem = {
  ...member,
  docScope: "mine",
  create: "n",
  send: "n",
  delete: "n",
  calendar: "n",
  mailread: "n",
  mailsend: "n",
};

/** The three kinds of role the presets are made of. */
export const forThemKinds = { admin, member, reader } as const;

/** The roles offered when one is created: family first, then business. */
export const rolePresets = [
  "family",
  "readOnly",
  "admin",
  "partner",
  "collaborator",
  "client",
] as const;
export const rolePresetSchema = z.enum(rolePresets);
export type RolePreset = z.infer<typeof rolePresetSchema>;

const presetKind = {
  family: "member",
  readOnly: "reader",
  admin: "admin",
  partner: "admin",
  collaborator: "member",
  client: "reader",
} as const satisfies Record<RolePreset, keyof typeof forThemKinds>;

export const forThemOfPreset = (preset: RolePreset): ForThem =>
  forThemKinds[presetKind[preset]];

/** A role saved before roles said anything, or a member without one. */
export const defaultForThem: ForThem = member;

const strength = { y: 2, a: 1, n: 0 } as const;

function wider<T extends ForThemAnswer>(left: T, right: T): T {
  return strength[left] >= strength[right] ? left : right;
}

/** Several roles: the most permissive wins, line by line, as rooms' rights. */
export function mergeForThem(list: readonly ForThem[]): ForThem {
  const [first, ...rest] = list;
  if (!first) return defaultForThem;
  return rest.reduce<ForThem>(
    (merged, next) => ({
      talk: wider(merged.talk, next.talk),
      others: wider(merged.others, next.others),
      docScope:
        merged.docScope === "all" || next.docScope === "all" ? "all" : "mine",
      create: wider(merged.create, next.create),
      receive: wider(merged.receive, next.receive),
      send: wider(merged.send, next.send),
      delete: wider(merged.delete, next.delete),
      calendar: wider(merged.calendar, next.calendar),
      mailread: wider(merged.mailread, next.mailread),
      mailsend: wider(merged.mailsend, next.mailsend),
      remind: wider(merged.remind, next.remind),
      web: wider(merged.web, next.web),
      computer: wider(merged.computer, next.computer),
      pay: wider(merged.pay, next.pay),
      vault: wider(merged.vault, next.vault),
      manage: wider(merged.manage, next.manage),
      decide:
        merged.decide === "first" || next.decide === "first" ? "first" : "all",
    }),
    first,
  );
}
