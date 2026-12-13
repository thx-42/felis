import type { Locale } from "@felis/shared";
import { and, asc, eq, gt } from "drizzle-orm";
import { handleOfMember } from "../board/board-tool-people.ts";
import type { Database } from "../db/database.ts";
import { goalMessage } from "../db/schema.ts";
import { tagWorkflowInput } from "../guard/entered.ts";
import { type TextKey, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { agreementsOf } from "./agreements.ts";
import { criteriaOf, type GoalRow, patchGoal, treeOf } from "./goal-rows.ts";
import { rootOf } from "./goal-thread.ts";

const at = (db: Database, memberId: string) =>
  `@${handleOfMember(db, memberId)}`;

export function criteriaText(db: Database, goalId: string): string {
  return criteriaOf(db, goalId)
    .map((one) => {
      const note = one.note ? ` (${one.note})` : "";
      return `- [${one.met ? "x" : " "}] ${one.text}${note}`;
    })
    .join("\n");
}

/** One line per part under a goal: who, what, where it stands. */
export function partsText(db: Database, row: GoalRow, locale: Locale): string {
  return treeOf(db, row.rootId)
    .filter((one) => one.id !== row.rootId)
    .map((one) =>
      translate(locale, "goals:model.part", {
        id: one.id,
        title: one.title,
        owner: at(db, one.ownerMemberId),
        status: translate(locale, `goals:status.${one.status}` as TextKey),
      }),
    )
    .join("\n");
}

export function agreementsText(
  db: Database,
  rootId: string,
  locale: Locale,
): string {
  return agreementsOf(db, rootId)
    .map((one) => {
      const missing = one.parties
        .filter((party) => !party.accepted)
        .map((party) => at(db, party.memberId));
      const state =
        missing.length === 0
          ? translate(locale, "goals:model.agreed")
          : translate(locale, "goals:model.notAgreed", {
              who: missing.join(", "),
            });
      return `### ${one.title} — ${state}\n${one.body}`;
    })
    .join("\n\n");
}

/** What the others wrote since the agent's last turn, then marked as read. */
function newWords(db: Database, row: GoalRow): string {
  const rows = db
    .select()
    .from(goalMessage)
    .where(
      and(
        eq(goalMessage.goalId, row.rootId),
        gt(goalMessage.id, row.readMessageId),
      ),
    )
    .orderBy(asc(goalMessage.id))
    .all();
  const last = rows.at(-1);
  if (last) patchGoal(db, row.id, { readMessageId: last.id });
  return rows
    .filter((one) => one.authorMemberId !== row.ownerMemberId)
    .map((one) => `${at(db, one.authorMemberId)}: ${one.bodyMd}`)
    .join("\n\n");
}

/**
 * What a part's agent is told at each turn. Only an objective a human launched
 * reads as a request: all that agents wrote is tagged apart, so that neither
 * the agent nor the guard takes it for an order of a human (D-094).
 */
export function turnAsk(db: Database, row: GoalRow): string {
  const locale = workspaceLocale(db, row.workspaceId);
  const root = rootOf(db, row);
  const t = (key: TextKey, params = {}) => translate(locale, key, params);
  const titled = (key: TextKey, body: string) =>
    body.trim() === "" ? [] : [`## ${t(key)}\n${body}`];
  const objective = (one: GoalRow) =>
    `**${one.title}**\n${one.objective}\n\n${criteriaText(db, one.id)}`;
  const approved = root.approvedBy !== null;
  const isRoot = row.id === root.id;
  const written = [
    ...(approved ? [] : titled("goals:model.headGoal", objective(root))),
    ...(isRoot ? [] : titled("goals:model.headPart", objective(row))),
    ...titled("goals:model.headParts", partsText(db, row, locale)),
    ...titled(
      "goals:model.headAgreements",
      agreementsText(db, root.id, locale),
    ),
    ...titled("goals:model.headWords", newWords(db, row)),
    ...titled("goals:model.headNews", row.news),
  ];
  return [
    t(isRoot ? "goals:model.turnRoot" : "goals:model.turnPart", {
      chief: at(db, row.createdByMemberId),
      left: root.maxTurns - root.turnsUsed,
    }),
    ...(approved ? titled("goals:model.headGoal", objective(root)) : []),
    ...(written.length > 0 ? [tagWorkflowInput(written.join("\n\n"))] : []),
    t("goals:model.howTo"),
  ].join("\n\n");
}

/** A goal as an agent reads it when it asks for one. */
export function goalText(db: Database, row: GoalRow): string {
  const locale = workspaceLocale(db, row.workspaceId);
  const status = translate(locale, `goals:status.${row.status}` as TextKey);
  return [
    `**${row.title}** (${row.id}) — ${at(db, row.ownerMemberId)} — ${status}`,
    row.objective,
    criteriaText(db, row.id),
    ...(row.report ? [row.report] : []),
    partsText(db, row, locale),
    agreementsText(db, row.rootId, locale),
  ]
    .filter((one) => one.trim() !== "")
    .join("\n\n");
}
