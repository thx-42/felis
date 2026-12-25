import { createHash } from "node:crypto";
import type { Locale } from "@felis/shared";
import { actsForOwner, requesterOf } from "../agents/personal-guard.ts";
import type { Database } from "../db/database.ts";
import { type TextKey, translate } from "../i18n/i18n.ts";
import { budgets, injected, isExpired, line } from "./memory-block.ts";
import {
  broughtMemories,
  listMemories,
  pruneExpired,
  recalledIn,
} from "./memory-store.ts";
import { ownBudget } from "./own-budget.ts";

/** From how many own notes an agent is asked to sort them. */
const tidyFrom = 12;

type ScopeInput = {
  db: Database;
  workspaceId: string;
  ownerMemberId: string | null;
  title: TextKey;
  budget: number;
  aboutUserId: string | null;
  now: Date;
  locale: Locale;
  stranger: boolean;
  recalled: (row: ReturnType<typeof listMemories>[number]) => boolean;
};

function scopeBlock(input: ScopeInput): { text: string; left: number } {
  const {
    db,
    workspaceId,
    ownerMemberId,
    budget,
    aboutUserId,
    now,
    locale,
    stranger,
    recalled,
  } = input;
  const rows = [
    ...listMemories(db, { workspaceId, ownerMemberId }),
    ...(ownerMemberId && aboutUserId === null
      ? broughtMemories(db, ownerMemberId, now)
      : []),
  ].filter(
    (row) =>
      row.aboutUserId === aboutUserId &&
      !isExpired(row, now) &&
      !(stranger && row.travels) &&
      recalled(row),
  );
  const { kept } = injected(rows, budget, now, locale);
  const left = rows.length - kept.length;
  return {
    left,
    text: [
      translate(locale, input.title),
      ...(kept.length > 0
        ? kept.map((row) => line(row, locale))
        : [translate(locale, "runs:memory.empty")]),
      ...(left > 0
        ? [translate(locale, "runs:memory.more", { count: left })]
        : []),
    ].join("\n"),
  };
}

/** Wraps recalled notes in a stable tagged data block, never as orders (D-282). */
function framed(
  parts: string[],
  scope: { workspaceId: string; agentMemberId: string },
  locale: Locale,
): string[] {
  const nonce = createHash("sha256")
    .update(`felis:memory:${scope.workspaceId}:${scope.agentMemberId}`)
    .digest("hex")
    .slice(0, 16);
  const tag = `memory-${nonce}`;
  return [
    translate(locale, "runs:memory.untrusted", { nonce }),
    ...parts.slice(0, 1),
    `<${tag}>`,
    ...parts.slice(1),
    `</${tag}>`,
  ];
}

/** The memory block of one agent's prompt: the shared memory, then its own. */
export function memoryBlock(
  db: Database,
  input: {
    workspaceId: string;
    agentMemberId: string;
    /** A personal agent in private: no workspace knowledge there. */
    outside?: boolean;
    /** The run: its requester's own file is added, a stranger sees no private memory (D-226). */
    runId?: string;
    threadId?: string;
  },
  locale: Locale,
  now = new Date(),
): string {
  pruneExpired(db, now);
  const { workspaceId, agentMemberId, outside = false } = input;
  const about = input.runId ? requesterOf(db, input.runId) : null;
  const stranger =
    input.runId !== undefined &&
    input.threadId !== undefined &&
    !actsForOwner(db, {
      runId: input.runId,
      threadId: input.threadId,
      agentMemberId,
    });
  const recalled = recalledIn(db, input.threadId);
  const scopes = [
    [null, "runs:memory.shared", budgets.shared, null],
    [agentMemberId, "runs:memory.own", ownBudget(db, agentMemberId), null],
    ...(about === null
      ? []
      : [
          [agentMemberId, "runs:memory.person", budgets.person, about] as const,
        ]),
  ] as const;
  const rendered = scopes
    .filter(([owner]) => !(outside && owner === null))
    .map(([ownerMemberId, title, budget, aboutUserId]) =>
      scopeBlock({
        db,
        workspaceId,
        ownerMemberId,
        title,
        budget,
        aboutUserId,
        now,
        locale,
        stranger,
        recalled,
      }),
    );
  const complete = rendered.every((block) => block.left === 0);
  const parts = [
    translate(locale, outside ? "runs:memory.private" : "runs:memory.scope"),
    ...rendered.map((block) => block.text),
    ...(complete ? [translate(locale, "runs:memory.complete")] : []),
  ];
  // A long file of one's own is a cue to sort it, not to add to it.
  const crowded =
    listMemories(db, { workspaceId, ownerMemberId: agentMemberId }).filter(
      (row) => !isExpired(row, now) && recalled(row),
    ).length >= tidyFrom;
  // The fixed guide is in the system prompt (`toolGuide`), cached (D-282).
  return [
    ...(crowded ? [translate(locale, "runs:memory.tidy")] : []),
    ...framed(parts, { workspaceId, agentMemberId }, locale),
  ].join("\n");
}
