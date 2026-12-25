import {
  createGoalSchema,
  draftGoalSchema,
  goalWordSchema,
  handOverGoalSchema,
  launchGoalSchema,
  resumeGoalSchema,
  updateGoalSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import { mayAnswer } from "../agents/personal-guard.ts";
import { findCard } from "../board/board-read.ts";
import { AppError } from "../errors.ts";
import { decideAgreement } from "../goals/agreements.ts";
import { draftGoal } from "../goals/goal-draft.ts";
import {
  goalToFollow,
  linksOf,
  resultText,
  taggedResult,
} from "../goals/goal-follow.ts";
import {
  changeGoal,
  launchAlways,
  reopenGoal,
  successor,
  tellGoal,
} from "../goals/goal-human.ts";
import { goalList } from "../goals/goal-list.ts";
import { inChargeOf, requireAgent } from "../goals/goal-people.ts";
import { type GoalRow, requireGoal } from "../goals/goal-rows.ts";
import {
  insertGoal,
  launchGoal,
  openGoalOnCard,
  refuseGoal,
} from "../goals/goal-store.ts";
import {
  goalDetail as detailOf,
  managesGoal,
  mayDecideGoal,
  seesGoal,
  type Viewer,
} from "../goals/goal-view.ts";
import type { RunService } from "../runs/service.ts";
import type { ToollessDeps } from "../runs/toolless.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

const base = "/workspaces/:workspaceId/goals";
const one = `${base}/:goalId`;

type Deps = ToollessDeps & { runs: RunService };
type GoalContext = Context<SessionEnv>;

/** The signed-in human in the workspace. */
function viewerOf({ db }: Deps, context: GoalContext) {
  const workspaceId = context.req.param("workspaceId");
  if (!workspaceId) throw new AppError("NOT_FOUND", "api:errors.notFound");
  const { userId } = context.var;
  const { id } = requireMember(db, userId, workspaceId);
  return { workspaceId, viewer: { memberId: id, userId } };
}

/** The goal of the address, when they see it. */
function goalIn(deps: Deps, context: GoalContext) {
  const { workspaceId, viewer } = viewerOf(deps, context);
  const id = context.req.param("goalId") ?? "";
  const found = requireGoal(deps.db, workspaceId, id);
  const row = requireGoal(deps.db, workspaceId, found.rootId);
  if (!seesGoal(deps.db, row, viewer.memberId, viewer.userId)) {
    throw new AppError("NOT_FOUND", "goals:errors.notFound");
  }
  return { row, viewer };
}

/** The same, when they may act on it. */
function managed(deps: Deps, context: GoalContext) {
  const found = goalIn(deps, context);
  if (!managesGoal(deps.db, found.row, found.viewer)) {
    throw new AppError("FORBIDDEN", "goals:errors.notYours");
  }
  return found;
}

/** All a page shows of a goal, with those before and after it. */
const goalDetail = (db: Deps["db"], row: GoalRow, viewer: Viewer) => ({
  ...detailOf(db, row, viewer),
  ...linksOf(db, row, viewer),
});

/** The goal as it is now, once the others were told. */
function answer(deps: Deps, row: GoalRow, viewer: Viewer) {
  const { goals } = deps.runs;
  goals.changed(row);
  goals.pump();
  return goalDetail(
    deps.db,
    requireGoal(deps.db, row.workspaceId, row.id),
    viewer,
  );
}

/** A human makes a goal, from a card or from nothing, and launches it. */
function creationRoutes(deps: Deps) {
  const { db } = deps;
  return new Hono<SessionEnv>()
    .get(base, (context) => {
      const { workspaceId, viewer } = viewerOf(deps, context);
      return context.json({ goals: goalList(db, workspaceId, viewer) });
    })
    .post(`${base}/draft`, jsonBody(draftGoalSchema), async (context) => {
      const { workspaceId, viewer } = viewerOf(deps, context);
      const { agentMemberId, text, after } = context.req.valid("json");
      const { userId } = viewer;
      requireAgent(db, workspaceId, agentMemberId);
      if (!mayAnswer(db, agentMemberId, userId)) {
        throw new AppError("AGENT_OWNER_ONLY", "goals:errors.ownerOnly");
      }
      const before =
        after && goalToFollow(db, workspaceId, after, viewer, agentMemberId);
      const result = before ? taggedResult(db, before) : undefined;
      const input = { workspaceId, agentMemberId, userId, text, result };
      return context.json(await draftGoal(deps, input));
    })
    .post(base, jsonBody(createGoalSchema), (context) => {
      const { workspaceId, viewer } = viewerOf(deps, context);
      const { cardId, assignee, after, ...input } = context.req.valid("json");
      if (cardId !== undefined) findCard(db, workspaceId, cardId);
      if (cardId !== undefined && openGoalOnCard(db, cardId)) {
        throw new AppError("INVALID_REQUEST", "goals:errors.hasGoal");
      }
      const inCharge = inChargeOf(db, workspaceId, assignee);
      if (!mayAnswer(db, inCharge.memberId, viewer.userId)) {
        throw new AppError("AGENT_OWNER_ONLY", "goals:errors.ownerOnly");
      }
      const before =
        after &&
        goalToFollow(db, workspaceId, after, viewer, inCharge.memberId);
      const row = insertGoal(db, {
        ...input,
        ...(before && {
          after: { row: before, news: resultText(db, before) },
        }),
        workspaceId,
        cardId,
        inCharge,
        by: viewer.memberId,
        requesterUserId: viewer.userId,
        approvedBy: viewer.userId,
        status: "active",
      });
      return context.json(answer(deps, row, viewer), 201);
    });
}

function agreementRoutes(deps: Deps) {
  const { db } = deps;
  return new Hono<SessionEnv>()
    .get(one, (context) => {
      const { row, viewer } = goalIn(deps, context);
      return context.json(goalDetail(db, row, viewer));
    })
    .patch(one, jsonBody(updateGoalSchema), (context) => {
      const { row, viewer } = managed(deps, context);
      changeGoal(db, row, context.req.valid("json"), viewer);
      return context.json(answer(deps, row, viewer));
    })
    .post(`${one}/launch`, jsonBody(launchGoalSchema), async (context) => {
      const { row, viewer } = managed(deps, context);
      // First what may be refused, so that an error means nothing started.
      if (context.req.valid("json").always) {
        await launchAlways(db, row, viewer.userId);
      }
      const now = requireGoal(db, row.workspaceId, row.id);
      launchGoal(db, now, viewer.userId);
      return context.json(answer(deps, row, viewer));
    })
    .post(`${one}/refuse`, (context) => {
      const { row, viewer } = managed(deps, context);
      refuseGoal(db, row);
      return context.json(answer(deps, row, viewer));
    })
    .post(`${one}/agreements/:agreementId/decide`, (context) => {
      const { row, viewer } = goalIn(deps, context);
      if (!mayDecideGoal(db, row, viewer)) {
        throw new AppError("FORBIDDEN", "goals:errors.notYours");
      }
      const id = context.req.param("agreementId") ?? "";
      if (!decideAgreement(db, row.id, id, viewer.memberId)) {
        throw new AppError("NOT_FOUND", "goals:errors.notFound");
      }
      return context.json(answer(deps, row, viewer));
    });
}

function steeringRoutes(deps: Deps) {
  const { db, runs } = deps;
  return new Hono<SessionEnv>()
    .post(`${one}/messages`, jsonBody(goalWordSchema), (context) => {
      const { row, viewer } = managed(deps, context);
      tellGoal(db, row, viewer.memberId, context.req.valid("json").body);
      return context.json(answer(deps, row, viewer), 201);
    })
    .post(`${one}/pause`, async (context) => {
      const { row, viewer } = managed(deps, context);
      await runs.goals.pause(row);
      return context.json(answer(deps, row, viewer));
    })
    .post(`${one}/resume`, jsonBody(resumeGoalSchema), (context) => {
      const { row, viewer } = managed(deps, context);
      runs.goals.resume(row, context.req.valid("json").addTurns);
      return context.json(answer(deps, row, viewer));
    })
    .post(`${one}/handover`, jsonBody(handOverGoalSchema), async (context) => {
      const { row, viewer } = managed(deps, context);
      const input = context.req.valid("json");
      const to = successor(db, row, input, viewer.userId);
      await runs.goals.handOver(row, input.from, to);
      return context.json(answer(deps, row, viewer));
    })
    .post(`${one}/stop`, async (context) => {
      const { row, viewer } = managed(deps, context);
      await runs.goals.stop(row);
      return context.json(answer(deps, row, viewer));
    })
    .post(`${one}/reopen`, jsonBody(goalWordSchema), (context) => {
      const { row, viewer } = managed(deps, context);
      reopenGoal(db, row, viewer.memberId, context.req.valid("json").body);
      return context.json(answer(deps, row, viewer));
    });
}

/** Goals: launched, followed and steered by humans (D-232). */
export function goalRoutes(deps: Deps) {
  return new Hono<SessionEnv>()
    .route("/", creationRoutes(deps))
    .route("/", agreementRoutes(deps))
    .route("/", steeringRoutes(deps));
}
