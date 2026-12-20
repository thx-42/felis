import {
  addPersonCardFactSchema,
  addPersonCardNoteSchema,
  answerPersonQuestionSchema,
  circleInputSchema,
  circleSchema,
  createPersonCardSchema,
  mergePersonCardsSchema,
  personCardDetailSchema,
  personCardListSchema,
  personQuestionSchema,
  setPersonCardNameSchema,
  updatePersonCardSchema,
  z,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Masker } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { viewerOf } from "../people/card-access.ts";
import { addFact } from "../people/card-facts.ts";
import type { CardActor } from "../people/card-log.ts";
import { mergeCards } from "../people/card-merge.ts";
import { setCardName } from "../people/card-names.ts";
import { addNote } from "../people/card-notes.ts";
import { answerQuestion, listQuestions } from "../people/card-questions.ts";
import {
  cardDetail,
  toCircle,
  toQuestion,
  visibleCard,
} from "../people/card-rows.ts";
import {
  createCircle,
  createEntity,
  deleteEntity,
  ensureDefaultCircle,
  listCards,
  listCircles,
  renameCircle,
  updateCard,
} from "../people/card-store.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

const base = "/workspaces/:ws/people-cards";
type Handler = (
  context: Context<SessionEnv>,
  db: Database,
  masker: Masker,
) => Response | Promise<Response>;

function bodyOf<T>(context: Context<SessionEnv>): T {
  const req = context.req as unknown as { valid(target: string): unknown };
  return req.valid("json") as T;
}

function param(context: Context<SessionEnv>, name: string): string {
  const value = context.req.param(name);
  if (!value) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return value;
}

function sessionOf(db: Database, masker: Masker, context: Context<SessionEnv>) {
  const workspaceId = param(context, "ws");
  const member = requireMember(db, context.var.userId, workspaceId);
  const actor: CardActor = { db, workspaceId, memberId: member.id, masker };
  return {
    actor,
    workspaceId,
    viewer: viewerOf(db, workspaceId, member.id),
  };
}

function visibleOf(db: Database, context: Context<SessionEnv>, masker: Masker) {
  const session = sessionOf(db, masker, context);
  const row = visibleCard(
    db,
    session.viewer,
    session.workspaceId,
    param(context, "id"),
  );
  return { ...session, row };
}

const listCardsRoute: Handler = (context, db, masker) => {
  const { actor, viewer } = sessionOf(db, masker, context);
  return context.json(personCardListSchema.parse(listCards(actor, viewer)));
};

const createCardRoute: Handler = (context, db, masker) => {
  const { actor } = sessionOf(db, masker, context);
  const body = bodyOf<z.infer<typeof createPersonCardSchema>>(context);
  const row = createEntity(actor, body);
  return context.json(personCardDetailSchema.parse(cardDetail(db, row)), 201);
};

const getCirclesRoute: Handler = (context, db, masker) => {
  const { actor, workspaceId } = sessionOf(db, masker, context);
  ensureDefaultCircle(actor);
  const circles = listCircles(db, workspaceId).map(toCircle);
  return context.json(z.array(circleSchema).parse(circles));
};

const createCircleRoute: Handler = (context, db, masker) => {
  const { actor } = sessionOf(db, masker, context);
  const { name } = bodyOf<z.infer<typeof circleInputSchema>>(context);
  return context.json(
    circleSchema.parse(toCircle(createCircle(actor, name))),
    201,
  );
};

const renameCircleRoute: Handler = (context, db, masker) => {
  const { actor } = sessionOf(db, masker, context);
  const { name } = bodyOf<z.infer<typeof circleInputSchema>>(context);
  const row = renameCircle(actor, param(context, "circleId"), name);
  return context.json(circleSchema.parse(toCircle(row)));
};

const getQuestionsRoute: Handler = (context, db, masker) => {
  const { actor, workspaceId } = sessionOf(db, masker, context);
  const questions = listQuestions(db, workspaceId, actor.memberId);
  return context.json(z.array(personQuestionSchema).parse(questions));
};

const answerQuestionRoute: Handler = (context, db, masker) => {
  const { actor } = sessionOf(db, masker, context);
  const { answer } =
    bodyOf<z.infer<typeof answerPersonQuestionSchema>>(context);
  const question = answerQuestion(actor, param(context, "qid"), answer);
  return context.json(personQuestionSchema.parse(question));
};

const getCardRoute: Handler = (context, db, masker) => {
  const { row } = visibleOf(db, context, masker);
  return context.json(personCardDetailSchema.parse(cardDetail(db, row)));
};

const updateCardRoute: Handler = (context, db, masker) => {
  const { actor, row } = visibleOf(db, context, masker);
  const input = bodyOf<z.infer<typeof updatePersonCardSchema>>(context);
  const updated = updateCard(actor, row, input);
  return context.json(personCardDetailSchema.parse(cardDetail(db, updated)));
};

const deleteCardRoute: Handler = (context, db, masker) => {
  const { actor, row } = visibleOf(db, context, masker);
  deleteEntity(actor, row);
  return context.body(null, 204);
};

const addFactRoute: Handler = (context, db, masker) => {
  const { actor, row } = visibleOf(db, context, masker);
  const input = bodyOf<z.infer<typeof addPersonCardFactSchema>>(context);
  const result = addFact(actor, row, input);
  if (result.kind === "question") {
    return context.json(
      { question: personQuestionSchema.parse(toQuestion(result.row)) },
      202,
    );
  }
  return context.json(personCardDetailSchema.parse(cardDetail(db, row)));
};

const addNoteRoute: Handler = (context, db, masker) => {
  const { actor, row } = visibleOf(db, context, masker);
  const { body } = bodyOf<z.infer<typeof addPersonCardNoteSchema>>(context);
  addNote(actor, row, body);
  return context.json(personCardDetailSchema.parse(cardDetail(db, row)));
};

const setNameRoute: Handler = (context, db, masker) => {
  const { actor, row } = visibleOf(db, context, masker);
  const input = bodyOf<z.infer<typeof setPersonCardNameSchema>>(context);
  setCardName(actor, row, input);
  return context.json(personCardDetailSchema.parse(cardDetail(db, row)));
};

const mergeRoute: Handler = (context, db, masker) => {
  const { actor, row } = visibleOf(db, context, masker);
  const { into } = bodyOf<z.infer<typeof mergePersonCardsSchema>>(context);
  const updated = mergeCards(actor, row, into);
  return context.json(personCardDetailSchema.parse(cardDetail(db, updated)));
};

/** People's cards and circles (D-299): members see theirs, admins all. */
export function peopleCardRoutes(db: Database, masker: Masker) {
  const route = (handler: Handler) => (context: Context<SessionEnv>) =>
    handler(context, db, masker);
  return new Hono<SessionEnv>()
    .get(base, route(listCardsRoute))
    .post(base, jsonBody(createPersonCardSchema), route(createCardRoute))
    .get(`${base}/circles`, route(getCirclesRoute))
    .post(
      `${base}/circles`,
      jsonBody(circleInputSchema),
      route(createCircleRoute),
    )
    .patch(
      `${base}/circles/:circleId`,
      jsonBody(circleInputSchema),
      route(renameCircleRoute),
    )
    .get(`${base}/questions`, route(getQuestionsRoute))
    .post(
      `${base}/questions/:qid/answer`,
      jsonBody(answerPersonQuestionSchema),
      route(answerQuestionRoute),
    )
    .get(`${base}/:id`, route(getCardRoute))
    .patch(
      `${base}/:id`,
      jsonBody(updatePersonCardSchema),
      route(updateCardRoute),
    )
    .delete(`${base}/:id`, route(deleteCardRoute))
    .post(
      `${base}/:id/facts`,
      jsonBody(addPersonCardFactSchema),
      route(addFactRoute),
    )
    .post(
      `${base}/:id/notes`,
      jsonBody(addPersonCardNoteSchema),
      route(addNoteRoute),
    )
    .put(
      `${base}/:id/names`,
      jsonBody(setPersonCardNameSchema),
      route(setNameRoute),
    )
    .post(
      `${base}/:id/merge`,
      jsonBody(mergePersonCardsSchema),
      route(mergeRoute),
    );
}
