import type { Locale } from "@felis/shared";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { ActivityWhere } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { card, cardAlias, cardFact, cardNote } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { perLocale, type TextKey, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { refusalText } from "../permissions/requester.ts";
import { planningIn } from "../runs/plan.ts";
import { agentViewer, maySeeCard } from "./card-access.ts";
import { addFact } from "./card-facts.ts";
import type { CardActor } from "./card-log.ts";
import { addNote } from "./card-notes.ts";
import { type CardRow, cardDetail } from "./card-rows.ts";
import { verifyFindings } from "./findings.ts";

const specs = perLocale((locale: Locale) => {
  const say = (key: TextKey) => translate(locale, key);
  const id = z
    .string()
    .trim()
    .min(1)
    .max(64)
    .describe(say("runs:tools.peopleCardId"));
  return {
    people_search: {
      description: say("runs:tools.peopleSearch"),
      inputSchema: z.object({
        query: z
          .string()
          .trim()
          .min(1)
          .max(200)
          .describe(say("runs:tools.peopleQuery")),
      }),
    },
    people_read: {
      description: say("runs:tools.peopleRead"),
      inputSchema: z.object({ id }),
    },
    people_add_fact: {
      description: say("runs:tools.peopleAddFact"),
      inputSchema: z.object({
        id,
        key: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .describe(say("runs:tools.peopleFactKey")),
        value: z
          .string()
          .trim()
          .min(1)
          .max(2_000)
          .describe(say("runs:tools.peopleFactValue")),
        source: z
          .string()
          .trim()
          .min(1)
          .max(300)
          .describe(say("runs:tools.peopleFactSource")),
        confidence: z
          .number()
          .int()
          .min(0)
          .max(100)
          .describe(say("runs:tools.peopleFactConfidence")),
      }),
    },
    people_note: {
      description: say("runs:tools.peopleNote"),
      inputSchema: z.object({
        id,
        body: z
          .string()
          .trim()
          .min(1)
          .max(20_000)
          .describe(say("runs:tools.peopleNoteBody")),
      }),
    },
  };
});

export function peopleToolSpecs(locale: Locale) {
  return {
    ...specs[locale],
    verify_findings: {
      description: translate(locale, "runs:tools.verifyFindings"),
      inputSchema: z.strictObject({}),
    },
  };
}

type Where = ActivityWhere & {
  dataDir?: string | undefined;
  threadId?: string | undefined;
};
type Answer = { text: string; failed: boolean };
type Ready = Where & { locale: Locale };
type ToolName = keyof ReturnType<typeof peopleToolSpecs>;
const actions: Record<ToolName, "card.read" | "card.write"> = {
  verify_findings: "card.read",
  people_search: "card.read",
  people_read: "card.read",
  people_add_fact: "card.write",
  people_note: "card.write",
};

export const peopleToolNames = Object.keys(actions);
const ok = (text: string): Answer => ({ text, failed: false });
const fail = (
  locale: Locale,
  key: TextKey,
  params: Record<string, string> = {},
): Answer => ({ text: translate(locale, key, params), failed: true });

function actorOf(where: Where): CardActor {
  return {
    db: where.db,
    workspaceId: where.workspaceId,
    memberId: where.agentMemberId,
    masker: where.registry,
    agent: { runId: where.runId, toolCallId: where.toolCallId },
  };
}

function visibleCardFor(where: Ready, id: string): CardRow | undefined {
  const row = where.db.select().from(card).where(eq(card.id, id)).get();
  if (!row || row.workspaceId !== where.workspaceId) return undefined;
  return maySeeCard(agentViewer(where.db, where.workspaceId), row)
    ? row
    : undefined;
}

function matchOf(db: Database, row: CardRow, term: string): string | undefined {
  if (row.name.toLowerCase().includes(term)) return row.name;
  const alias = db
    .select({ name: cardAlias.name })
    .from(cardAlias)
    .where(eq(cardAlias.cardId, row.id))
    .all()
    .find((one) => one.name.toLowerCase().includes(term));
  if (alias) return alias.name;
  const fact = db
    .select()
    .from(cardFact)
    .where(eq(cardFact.cardId, row.id))
    .all()
    .find(
      (one) =>
        one.key.toLowerCase().includes(term) ||
        one.value.toLowerCase().includes(term),
    );
  if (fact) return `${fact.key} : ${fact.value}`;
  const note = db
    .select()
    .from(cardNote)
    .where(eq(cardNote.cardId, row.id))
    .all()
    .find((one) => one.body.toLowerCase().includes(term));
  return note?.body;
}

function search(where: Ready, raw: unknown): Answer {
  const { query } = specs[where.locale].people_search.inputSchema.parse(raw);
  const term = query.toLowerCase();
  const viewer = agentViewer(where.db, where.workspaceId);
  const rows = where.db
    .select()
    .from(card)
    .where(eq(card.workspaceId, where.workspaceId))
    .orderBy(asc(card.name), asc(card.id))
    .all()
    .filter((row) => maySeeCard(viewer, row));
  const lines = rows.flatMap((row) => {
    const match = matchOf(where.db, row, term);
    return match === undefined
      ? []
      : [`- ${row.id} : ${row.name} — ${match.slice(0, 160)}`];
  });
  return ok(
    lines.length > 0
      ? lines.slice(0, 20).join("\n")
      : translate(where.locale, "runs:model.people.nothing", { query }),
  );
}

function read(where: Ready, raw: unknown): Answer {
  const { id } = specs[where.locale].people_read.inputSchema.parse(raw);
  const row = visibleCardFor(where, id);
  if (!row) {
    return fail(where.locale, "runs:model.people.cardNotFound", { id });
  }
  return ok(JSON.stringify(cardDetail(where.db, row), null, 2));
}

function addFactTool(where: Ready, raw: unknown): Answer {
  const input = specs[where.locale].people_add_fact.inputSchema.parse(raw);
  const row = visibleCardFor(where, input.id);
  if (!row) {
    return fail(where.locale, "runs:model.people.cardNotFound", {
      id: input.id,
    });
  }
  const result = addFact(actorOf(where), row, {
    key: input.key,
    value: input.value,
    source: input.source,
    confidence: input.confidence,
  });
  if (result.kind === "question") {
    return ok(
      translate(where.locale, "runs:model.people.questionAsked", {
        name: row.name,
        question: result.row.question,
      }),
    );
  }
  return ok(
    translate(where.locale, "runs:model.people.factAdded", {
      name: row.name,
      key: input.key,
      value: input.value,
    }),
  );
}

function note(where: Ready, raw: unknown): Answer {
  const { id, body } = specs[where.locale].people_note.inputSchema.parse(raw);
  const row = visibleCardFor(where, id);
  if (!row) {
    return fail(where.locale, "runs:model.people.cardNotFound", { id });
  }
  addNote(actorOf(where), row, body);
  return ok(
    translate(where.locale, "runs:model.people.noteAdded", { name: row.name }),
  );
}

const handlers: Record<
  ToolName,
  (where: Ready, raw: unknown) => Answer | Promise<Answer>
> = {
  verify_findings: async (where, raw) => {
    peopleToolSpecs(where.locale).verify_findings.inputSchema.parse(raw);
    return ok(
      translate(
        where.locale,
        (await verifyFindings(where))
          ? "runs:tools.findingsPosted"
          : "runs:tools.noFindings",
      ),
    );
  },
  people_search: search,
  people_read: read,
  people_add_fact: addFactTool,
  people_note: note,
};

/** The people tools: each call shows in the conversation (D-092). */
export async function peopleTool(
  where: Where,
  name: string,
  input: unknown,
): Promise<Answer> {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const tool = toolNameOf(name);
  const handler = tool ? handlers[tool] : undefined;
  const action = tool ? actions[tool] : "card.read";
  const verdict = authorize({
    actorMemberId: where.agentMemberId,
    targetMemberId: where.agentMemberId,
    action,
    planning: planningIn(where.db, where.threadId),
  });
  if (verdict !== "allow" || !handler) {
    return {
      text: refusalText(locale, { action }),
      failed: true,
    };
  }
  try {
    return await handler({ ...where, locale }, input);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return { text: error.messageIn(locale), failed: true };
  }
}

function toolNameOf(name: string): ToolName | undefined {
  return peopleToolNames.includes(name) ? (name as ToolName) : undefined;
}
