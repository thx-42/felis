import {
  type ActivityItem,
  activityExportFormatSchema,
  activityPageSchema,
  activityQuerySchema,
  hasRight,
} from "@felis/shared";
import { stringify } from "csv-stringify/sync";
import { type Context, Hono } from "hono";
import type { Masker } from "../activity/record.ts";
import { activityPage, type Reader } from "../activity/view.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { readRoleBook } from "../roles/role-book.ts";
import { requireMember, type SessionEnv } from "./session.ts";

/** The most lines one export carries. */
const exportLimit = 10_000;

/** Admins (the owner, or a role with the workspace right) read everything. */
function readerOf(db: Database, context: Context<SessionEnv>): Reader {
  const workspaceId = context.req.param("ws");
  if (!workspaceId) throw new AppError("NOT_FOUND", "api:errors.notFound");
  const { userId } = context.var;
  const self = requireMember(db, userId, workspaceId);
  const admin =
    self.role === "owner" ||
    hasRight(readRoleBook(db, workspaceId), self.id, "workspace");
  return { workspaceId, memberId: self.id, userId, admin };
}

function queryOf(context: Context<SessionEnv>) {
  const parsed = activityQuerySchema.safeParse(context.req.query());
  if (!parsed.success) {
    throw new AppError("INVALID_REQUEST", "api:errors.invalidForm");
  }
  return parsed.data;
}

function allOf(
  db: Database,
  masker: Masker,
  reader: Reader,
  context: Context<SessionEnv>,
) {
  const query = queryOf(context);
  const items: ActivityItem[] = [];
  let cursor: string | undefined;
  do {
    const page = activityPage(db, masker, reader, {
      ...query,
      ...(cursor && { cursor }),
    });
    items.push(...page.items);
    cursor = page.next ?? undefined;
  } while (cursor && items.length < exportLimit);
  return items.slice(0, exportLimit);
}

const json = (value: unknown) =>
  value === null || value === undefined ? "" : JSON.stringify(value);

function csvOf(items: ActivityItem[]): string {
  return stringify(
    items.map((item) => [
      item.at,
      item.kind,
      item.agentMemberId ?? "",
      item.forMemberId ?? "",
      item.summaryKey,
      json(item.summaryParams),
      json(item.allowedBy),
      json(item.before),
      json(item.after),
    ]),
    {
      header: true,
      columns: [
        "at",
        "kind",
        "agent",
        "for",
        "action",
        "details",
        "allowedBy",
        "before",
        "after",
      ],
    },
  );
}

/**
 * The activity log of a workspace (D-294): read and exported, never changed.
 * No route writes, rewrites or deletes a line.
 */
export function activityRoutes(db: Database, masker: Masker) {
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/activity", (context) => {
      const reader = readerOf(db, context);
      return context.json(
        activityPageSchema.parse(
          activityPage(db, masker, reader, queryOf(context)),
        ),
      );
    })
    .get("/workspaces/:ws/activity/export", (context) => {
      const reader = readerOf(db, context);
      const format = activityExportFormatSchema.safeParse(
        context.req.query("format"),
      );
      if (!format.success) {
        throw new AppError("INVALID_REQUEST", "api:errors.invalidForm");
      }
      const items = allOf(db, masker, reader, context);
      const day = new Date().toISOString().slice(0, 10);
      context.header(
        "content-disposition",
        `attachment; filename="felis-activity-${day}.${format.data}"`,
      );
      if (format.data === "json") {
        context.header("content-type", "application/json; charset=utf-8");
        return context.body(JSON.stringify(items, null, 2));
      }
      context.header("content-type", "text/csv; charset=utf-8");
      return context.body(csvOf(items));
    });
}
