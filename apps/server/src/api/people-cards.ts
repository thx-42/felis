import {
  addPersonCardFactSchema,
  addPersonCardNoteSchema,
  answerPersonQuestionSchema,
  circleInputSchema,
  createPersonCardSchema,
  libraryGraphSchema,
  mergePersonCardsSchema,
  personCardDetailSchema,
  personQuestionSchema,
  setPersonCardNameSchema,
  updatePersonCardSchema,
  z,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Masker } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { cardGraph } from "../library/document-graph.ts";
import { viewerOf } from "../people/card-access.ts";
import { addFact } from "../people/card-facts.ts";
import type { CardActor } from "../people/card-log.ts";
import { mergeCards } from "../people/card-merge.ts";
import { setCardName } from "../people/card-names.ts";
import { addNote } from "../people/card-notes.ts";
import { answerQuestion, listQuestions } from "../people/card-questions.ts";
import {
  cardDetailWithDocuments,
  toCircle,
  toQuestion,
  visibleCard,
} from "../people/card-rows.ts";
import {
  createCircle,
  createEntity,
  deleteEntity,
  listCards,
  renameCircle,
  updateCard,
} from "../people/card-store.ts";
import { reviewFact } from "../people/fact-review.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

const base = "/workspaces/:ws/people-cards";
type Handler = (
  context: Context<SessionEnv>,
  db: Database,
  masker: Masker,
  dataDir: string,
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

function sessionOf(
  db: Database,
  masker: Masker,
  context: Context<SessionEnv>,
  dataDir: string,
) {
  const workspaceId = param(context, "ws");
  const member = requireMember(db, context.var.userId, workspaceId);
  const actor: CardActor = {
    db,
    workspaceId,
    memberId: member.id,
    masker,
    dataDir,
  };
  return {
    actor,
    workspaceId,
    viewer: viewerOf(db, workspaceId, member.id),
  };
}

function visibleOf(
  db: Database,
  context: Context<SessionEnv>,
  masker: Masker,
  dataDir: string,
) {
  const session = sessionOf(db, masker, context, dataDir);
  const row = visibleCard(
    db,
    session.viewer,
    session.workspaceId,
    param(context, "id"),
  );
  return { ...session, row };
}

const listCardsRoute: Handler = (context, db, masker, dataDir) => {
  const { actor, viewer } = sessionOf(db, masker, context, dataDir);
  return context.json(listCards(actor, viewer));
};

const createCardRoute: Handler = async (context, db, masker, dataDir) => {
  const { actor } = sessionOf(db, masker, context, dataDir);
  const body = bodyOf<z.infer<typeof createPersonCardSchema>>(context);
  const row = createEntity(actor, body);
  return context.json(
    personCardDetailSchema.parse(
      await cardDetailWithDocuments({ db, dataDir }, row),
    ),
    201,
  );
};

const getCirclesRoute: Handler = (context, db, masker, dataDir) => {
  const { actor, viewer } = sessionOf(db, masker, context, dataDir);
  return context.json(listCards(actor, viewer).circles);
};

const createCircleRoute: Handler = (context, db, masker, dataDir) => {
  const { actor } = sessionOf(db, masker, context, dataDir);
  const { name } = bodyOf<z.infer<typeof circleInputSchema>>(context);
  return context.json(toCircle(createCircle(actor, name)), 201);
};

const renameCircleRoute: Handler = (context, db, masker, dataDir) => {
  const { actor } = sessionOf(db, masker, context, dataDir);
  const { name } = bodyOf<z.infer<typeof circleInputSchema>>(context);
  const row = renameCircle(actor, param(context, "circleId"), name);
  return context.json(toCircle(row));
};

const getQuestionsRoute: Handler = (context, db, masker, dataDir) => {
  const { actor, workspaceId } = sessionOf(db, masker, context, dataDir);
  const questions = listQuestions(db, workspaceId, actor.memberId);
  return context.json(z.array(personQuestionSchema).parse(questions));
};

const answerQuestionRoute: Handler = async (context, db, masker, dataDir) => {
  const { actor } = sessionOf(db, masker, context, dataDir);
  const { answer } =
    bodyOf<z.infer<typeof answerPersonQuestionSchema>>(context);
  const question = await answerQuestion(actor, param(context, "qid"), answer);
  return context.json(personQuestionSchema.parse(question));
};

const getCardRoute: Handler = async (context, db, masker, dataDir) => {
  const { row } = visibleOf(db, context, masker, dataDir);
  return context.json(
    personCardDetailSchema.parse(
      await cardDetailWithDocuments({ db, dataDir }, row),
    ),
  );
};

const updateCardRoute: Handler = async (context, db, masker, dataDir) => {
  const { actor, row } = visibleOf(db, context, masker, dataDir);
  const input = bodyOf<z.infer<typeof updatePersonCardSchema>>(context);
  const updated = updateCard(actor, row, input);
  return context.json(
    personCardDetailSchema.parse(
      await cardDetailWithDocuments({ db, dataDir }, updated),
    ),
  );
};

const deleteCardRoute: Handler = async (context, db, masker, dataDir) => {
  const { actor, row } = visibleOf(db, context, masker, dataDir);
  await deleteEntity(actor, row);
  return context.body(null, 204);
};

const reviewRoute =
  (confirm: boolean): Handler =>
  (context, db, masker, dataDir) => {
    const { actor, row } = visibleOf(db, context, masker, dataDir);
    reviewFact(actor, row, param(context, "factId"), confirm);
    return context.body(null, 204);
  };

const addFactRoute: Handler = async (context, db, masker, dataDir) => {
  const { actor, row } = visibleOf(db, context, masker, dataDir);
  const input = bodyOf<z.infer<typeof addPersonCardFactSchema>>(context);
  const result = addFact(actor, row, input);
  if (result.kind === "question") {
    return context.json(
      { question: personQuestionSchema.parse(toQuestion(result.row)) },
      202,
    );
  }
  return context.json(
    personCardDetailSchema.parse(
      await cardDetailWithDocuments({ db, dataDir }, row),
    ),
  );
};

const addNoteRoute: Handler = async (context, db, masker, dataDir) => {
  const { actor, row } = visibleOf(db, context, masker, dataDir);
  const { body } = bodyOf<z.infer<typeof addPersonCardNoteSchema>>(context);
  addNote(actor, row, body);
  return context.json(
    personCardDetailSchema.parse(
      await cardDetailWithDocuments({ db, dataDir }, row),
    ),
  );
};

const setNameRoute: Handler = async (context, db, masker, dataDir) => {
  const { actor, row } = visibleOf(db, context, masker, dataDir);
  const input = bodyOf<z.infer<typeof setPersonCardNameSchema>>(context);
  setCardName(actor, row, input);
  return context.json(
    personCardDetailSchema.parse(
      await cardDetailWithDocuments({ db, dataDir }, row),
    ),
  );
};

const mergeRoute: Handler = async (context, db, masker, dataDir) => {
  const { actor, row } = visibleOf(db, context, masker, dataDir);
  const { into } = bodyOf<z.infer<typeof mergePersonCardsSchema>>(context);
  const updated = await mergeCards(actor, row, into);
  return context.json(
    personCardDetailSchema.parse(
      await cardDetailWithDocuments({ db, dataDir }, updated),
    ),
  );
};

const graphRoute: Handler = async (context, db, masker, dataDir) => {
  const { workspaceId, viewer, row } = visibleOf(db, context, masker, dataDir);
  const graph = await cardGraph({ db, dataDir }, workspaceId, viewer, row);
  return context.json(libraryGraphSchema.parse(graph));
};

/** People's cards and circles (D-299): members see theirs, admins all. */
export function peopleCardRoutes(
  db: Database,
  masker: Masker,
  dataDir: string,
) {
  const route = (handler: Handler) => (context: Context<SessionEnv>) =>
    handler(context, db, masker, dataDir);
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
    .get(`${base}/:id/graph`, route(graphRoute))
    .get(`${base}/:id`, route(getCardRoute))
    .patch(
      `${base}/:id`,
      jsonBody(updatePersonCardSchema),
      route(updateCardRoute),
    )
    .post(`${base}/:id/facts/:factId/confirm`, route(reviewRoute(true)))
    .post(`${base}/:id/facts/:factId/reject`, route(reviewRoute(false)))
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
