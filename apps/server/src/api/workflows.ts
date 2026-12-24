import {
  openWorkflowConversationSchema,
  type SaveWorkflow,
  saveWorkflowSchema,
  workflowConversationSchema,
  workflowDetailSchema,
  workflowProposalSchema,
  workflowRunsSchema,
  workflowsSchema,
  workflowTrialSchema,
} from "@felis/shared";
import { and, desc, eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { user, workflow, workflowProposal, workflowRun } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import {
  eraseWorkflowThreads,
  openWorkflowConversation,
  workflowConversation,
  workflowThreads,
} from "../proactive/workflow-chat.ts";
import { workflowIn } from "../proactive/workflow-store.ts";
import type { WorkflowService } from "../proactive/workflows.ts";
import type { RunService } from "../runs/service.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";
import { detail, proposalView, runView, summary } from "./workflow-views.ts";

type WorkflowContext = Context<SessionEnv>;

function requiredParam(context: WorkflowContext, name: string): string {
  const value = context.req.param(name);
  if (!value) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return value;
}

function memberWorkspace(db: Database, context: WorkflowContext) {
  const workspaceId = requiredParam(context, "ws");
  const member = requireMember(db, context.var.userId, workspaceId);
  return { workspaceId, memberId: member.id };
}

function handleOf(db: Database, userId: string): string {
  return (
    db
      .select({ handle: user.handle })
      .from(user)
      .where(eq(user.id, userId))
      .get()?.handle ?? ""
  );
}

function list(db: Database, context: WorkflowContext) {
  const { workspaceId } = memberWorkspace(db, context);
  const rows = db
    .select()
    .from(workflow)
    .where(eq(workflow.workspaceId, workspaceId))
    .orderBy(desc(workflow.updatedAt))
    .all();
  return context.json(
    workflowsSchema.parse({
      workflows: rows.map((row) => summary(db, row)),
    }),
  );
}

function create(
  db: Database,
  workflows: WorkflowService,
  context: WorkflowContext,
  input: SaveWorkflow,
) {
  const { workspaceId, memberId } = memberWorkspace(db, context);
  const row = workflows.save({ workspaceId, memberId }, input);
  return context.json(workflowDetailSchema.parse(detail(row)), 201);
}

function get(db: Database, context: WorkflowContext) {
  const { workspaceId } = memberWorkspace(db, context);
  return context.json(
    workflowDetailSchema.parse(
      detail(workflowIn(db, workspaceId, requiredParam(context, "id"))),
    ),
  );
}

function update(
  db: Database,
  workflows: WorkflowService,
  context: WorkflowContext,
  input: SaveWorkflow,
) {
  const { workspaceId, memberId } = memberWorkspace(db, context);
  const id = requiredParam(context, "id");
  const row = workflows.save({ workspaceId, id, memberId }, input);
  return context.json(workflowDetailSchema.parse(detail(row)));
}

async function remove(
  db: Database,
  workflows: WorkflowService,
  runs: RunService,
  context: WorkflowContext,
) {
  const { workspaceId } = memberWorkspace(db, context);
  const id = requiredParam(context, "id");
  const threads = workflowThreads(db, id);
  workflows.remove(workspaceId, id);
  await eraseWorkflowThreads(db, runs, threads);
  return context.body(null, 204);
}

function launch(
  db: Database,
  workflows: WorkflowService,
  context: WorkflowContext,
) {
  const { workspaceId, memberId } = memberWorkspace(db, context);
  const id = requiredParam(context, "id");
  // Answers 404 before accepting, then the run happens in the background.
  workflowIn(db, workspaceId, id);
  workflows.start({
    workspaceId,
    workflowId: id,
    handle: handleOf(db, context.var.userId),
    by: memberId,
  });
  return context.json({}, 202);
}

function trial(
  db: Database,
  workflows: WorkflowService,
  context: WorkflowContext,
) {
  const { workspaceId } = memberWorkspace(db, context);
  const id = requiredParam(context, "id");
  workflowIn(db, workspaceId, id);
  return workflows
    .trial({
      workspaceId,
      workflowId: id,
      handle: handleOf(db, context.var.userId),
    })
    .then((result) => context.json(workflowTrialSchema.parse(result)));
}

function runs(db: Database, context: WorkflowContext) {
  const { workspaceId } = memberWorkspace(db, context);
  const id = requiredParam(context, "id");
  workflowIn(db, workspaceId, id);
  const rows = db
    .select()
    .from(workflowRun)
    .where(eq(workflowRun.workflowId, id))
    .orderBy(desc(workflowRun.startedAt))
    .limit(20)
    .all();
  return context.json(
    workflowRunsSchema.parse({
      runs: rows.map((row) => runView(db, row)),
    }),
  );
}

function proposal(db: Database, context: WorkflowContext) {
  const { workspaceId } = memberWorkspace(db, context);
  const row = db
    .select()
    .from(workflowProposal)
    .where(
      and(
        eq(workflowProposal.id, requiredParam(context, "id")),
        eq(workflowProposal.workspaceId, workspaceId),
      ),
    )
    .get();
  if (!row) throw new AppError("NOT_FOUND", "runs:errors.proposalNotFound");
  return context.json(workflowProposalSchema.parse(proposalView(row)));
}

function accept(
  db: Database,
  workflows: WorkflowService,
  context: WorkflowContext,
) {
  const { workspaceId, memberId } = memberWorkspace(db, context);
  const saved = workflows.accept({
    workspaceId,
    proposalId: requiredParam(context, "id"),
    memberId,
  });
  return context.json(workflowDetailSchema.parse(detail(saved)));
}

function decline(
  db: Database,
  workflows: WorkflowService,
  context: WorkflowContext,
) {
  const { workspaceId, memberId } = memberWorkspace(db, context);
  workflows.decline({
    workspaceId,
    proposalId: requiredParam(context, "id"),
    memberId,
  });
  return context.body(null, 204);
}

function conversationRoutes(db: Database) {
  const reader = (context: WorkflowContext) => ({
    ...memberWorkspace(db, context),
    workflowId: requiredParam(context, "id"),
  });
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/workflows/:id/conversation", (context) =>
      context.json(
        workflowConversationSchema.parse({
          conversation: workflowConversation(db, reader(context)),
        }),
      ),
    )
    .post(
      "/workspaces/:ws/workflows/:id/conversation",
      jsonBody(openWorkflowConversationSchema),
      (context) =>
        context.json(
          workflowConversationSchema.parse({
            conversation: openWorkflowConversation(db, {
              ...reader(context),
              userId: context.var.userId,
              agentId: context.req.valid("json").agentId,
            }),
          }),
        ),
    );
}

export function workflowRoutes(
  db: Database,
  workflows: WorkflowService,
  service: RunService,
) {
  return new Hono<SessionEnv>()
    .route("/", conversationRoutes(db))
    .get("/workspaces/:ws/workflows", (context) => list(db, context))
    .post(
      "/workspaces/:ws/workflows",
      jsonBody(saveWorkflowSchema),
      (context) => create(db, workflows, context, context.req.valid("json")),
    )
    .get("/workspaces/:ws/workflows/:id", (context) => get(db, context))
    .put(
      "/workspaces/:ws/workflows/:id",
      jsonBody(saveWorkflowSchema),
      (context) => update(db, workflows, context, context.req.valid("json")),
    )
    .delete("/workspaces/:ws/workflows/:id", (context) =>
      remove(db, workflows, service, context),
    )
    .post("/workspaces/:ws/workflows/:id/launch", (context) =>
      launch(db, workflows, context),
    )
    .post("/workspaces/:ws/workflows/:id/trial", (context) =>
      trial(db, workflows, context),
    )
    .get("/workspaces/:ws/workflows/:id/runs", (context) => runs(db, context))
    .get("/workspaces/:ws/workflow-proposals/:id", (context) =>
      proposal(db, context),
    )
    .post("/workspaces/:ws/workflow-proposals/:id/accept", (context) =>
      accept(db, workflows, context),
    )
    .post("/workspaces/:ws/workflow-proposals/:id/decline", (context) =>
      decline(db, workflows, context),
    );
}
