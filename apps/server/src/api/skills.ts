import {
  type RestoreSkill,
  restoreSkillSchema,
  type SaveSkill,
  saveSkillSchema,
  skillHistorySchema,
  skillListSchema,
  skillNameSchema,
  skillSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import {
  emptySkillMeta,
  recordRevision,
  skillMetas,
  skillRevisionById,
  skillRevisions,
} from "../skills/skill-history.ts";
import {
  deleteSkill,
  listSkills,
  readSkill,
  skillExists,
  writeSkill,
} from "../skills/skill-store.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type SkillContext = Context<SessionEnv>;

function requiredParam(context: SkillContext, name: string): string {
  const value = context.req.param(name);
  if (!value) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return value;
}

/** The workspace, and the human member acting in it. */
function workspaceOf(db: Database, context: SkillContext) {
  const workspaceId = requiredParam(context, "ws");
  const row = requireMember(db, context.var.userId, workspaceId);
  return { workspaceId, memberId: row.id };
}

function routeName(context: SkillContext): string {
  const name = requiredParam(context, "name");
  if (!skillNameSchema.safeParse(name).success) {
    throw new AppError("INVALID_REQUEST", "api:errors.invalidSkillName", {
      params: { name },
    });
  }
  return name;
}

async function list(db: Database, dataDir: string, context: SkillContext) {
  const { workspaceId } = workspaceOf(db, context);
  const metas = skillMetas(db, workspaceId);
  const skills = (await listSkills(dataDir, workspaceId)).map((skill) => ({
    ...skill,
    meta: metas.get(skill.name) ?? emptySkillMeta(),
  }));
  return context.json(skillListSchema.parse({ skills }));
}

async function get(db: Database, dataDir: string, context: SkillContext) {
  const { workspaceId } = workspaceOf(db, context);
  const skill = await readSkill(dataDir, workspaceId, routeName(context));
  return context.json(skillSchema.parse(skill));
}

async function save(
  db: Database,
  dataDir: string,
  context: SkillContext,
  input: SaveSkill,
) {
  const { workspaceId, memberId } = workspaceOf(db, context);
  const name = routeName(context);
  const existed = await skillExists(dataDir, workspaceId, name);
  if (input.create && existed) {
    throw new AppError("ALREADY_EXISTS", "skills:errors.exists", {
      params: { name },
    });
  }
  if (input.before && existed) {
    const now = await readSkill(dataDir, workspaceId, name);
    const { description, body } = input.before;
    if (now.description !== description || now.body !== body) {
      throw new AppError("SKILL_STALE", "skills:errors.stale", {
        params: { name },
      });
    }
  }
  const skill = { name, description: input.description, body: input.body };
  await writeSkill(dataDir, workspaceId, skill);
  recordRevision(db, {
    workspaceId,
    name,
    action: existed ? "update" : "create",
    authorMemberId: memberId,
    description: skill.description,
    body: skill.body,
  });
  return context.json(skillSchema.parse(skill));
}

async function remove(db: Database, dataDir: string, context: SkillContext) {
  const { workspaceId, memberId } = workspaceOf(db, context);
  const name = routeName(context);
  const skill = await readSkill(dataDir, workspaceId, name);
  await deleteSkill(dataDir, workspaceId, name);
  recordRevision(db, {
    workspaceId,
    name,
    action: "delete",
    authorMemberId: memberId,
    description: skill.description,
    body: skill.body,
  });
  return context.body(null, 204);
}

function history(db: Database, context: SkillContext) {
  const { workspaceId } = workspaceOf(db, context);
  const name = routeName(context);
  return context.json(
    skillHistorySchema.parse({
      revisions: skillRevisions(db, workspaceId, name),
    }),
  );
}

async function restore(
  db: Database,
  dataDir: string,
  context: SkillContext,
  input: RestoreSkill,
) {
  const { workspaceId, memberId } = workspaceOf(db, context);
  const name = routeName(context);
  const revision = skillRevisionById(db, workspaceId, name, input.revisionId);
  if (!revision) {
    throw new AppError("NOT_FOUND", "skills:errors.revisionNotFound", {
      params: { name, revisionId: input.revisionId },
    });
  }
  const skill = {
    name,
    description: revision.description,
    body: revision.body,
  };
  await writeSkill(dataDir, workspaceId, skill);
  recordRevision(db, {
    workspaceId,
    name,
    action: "restore",
    authorMemberId: memberId,
    description: skill.description,
    body: skill.body,
  });
  return context.json(skillSchema.parse(skill));
}

export function skillRoutes(db: Database, dataDir: string) {
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/skills", (context) => list(db, dataDir, context))
    .get("/workspaces/:ws/skills/:name", (context) => get(db, dataDir, context))
    .put("/workspaces/:ws/skills/:name", jsonBody(saveSkillSchema), (context) =>
      save(db, dataDir, context, context.req.valid("json")),
    )
    .delete("/workspaces/:ws/skills/:name", (context) =>
      remove(db, dataDir, context),
    )
    .get("/workspaces/:ws/skills/:name/history", (context) =>
      history(db, context),
    )
    .post(
      "/workspaces/:ws/skills/:name/restore",
      jsonBody(restoreSkillSchema),
      (context) => restore(db, dataDir, context, context.req.valid("json")),
    );
}
