import type { AddPerson, PersonCode } from "@felis/shared";
import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { gatewayConnection, member } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { requireRight } from "../roles/role-guard.ts";
import { giveRole } from "../roles/role-store.ts";
import { createMemberCode } from "./member-codes.ts";

type Asker = { db: Database; userId: string; workspaceId: string };

/** The shared connections a person can write to: not anyone's own. */
function reachOf(db: Database, workspaceId: string) {
  return db
    .select({
      network: gatewayConnection.network,
      name: gatewayConnection.name,
      accountLabel: gatewayConnection.accountLabel,
    })
    .from(gatewayConnection)
    .where(
      and(
        eq(gatewayConnection.workspaceId, workspaceId),
        isNull(gatewayConnection.ownerMemberId),
        eq(gatewayConnection.paused, false),
      ),
    )
    .all();
}

export function codeFor(db: Database, workspaceId: string, memberId: string) {
  const { code, expiresAt } = createMemberCode(db, {
    workspaceId,
    memberId,
    kind: "link",
  });
  return {
    memberId,
    code,
    expiresAt: expiresAt.toISOString(),
    reach: reachOf(db, workspaceId),
  } satisfies PersonCode;
}

/**
 * A person without a felis account joins as a member, with the role chosen
 * (D-296). Adding people takes the workspace right.
 */
export function addPerson(asker: Asker, input: AddPerson): PersonCode {
  const { db, workspaceId } = asker;
  const self = requireRight(db, asker.userId, workspaceId, "workspace");
  const id = insertPerson(db, workspaceId, input.name);
  if (input.roleId !== null) {
    try {
      giveRole({ db, workspaceId, memberId: self.id }, id, input.roleId);
    } catch (error) {
      // Nobody is left half added with a role they could not get.
      db.delete(member).where(eq(member.id, id)).run();
      throw error;
    }
  }
  return codeFor(db, workspaceId, id);
}

/** A member without an account, by name only; its id. */
export function insertPerson(
  db: Database,
  workspaceId: string,
  name: string,
): string {
  const id = newId();
  db.insert(member)
    .values({
      id,
      workspaceId,
      displayName: name,
      role: "member",
      joinedAt: new Date(),
    })
    .run();
  return id;
}

/** A fresh code for a person still without an account; the last one stops. */
export function newPersonCode(asker: Asker, memberId: string): PersonCode {
  const { db, workspaceId } = asker;
  requireRight(db, asker.userId, workspaceId, "workspace");
  const person = db
    .select({ id: member.id })
    .from(member)
    .where(
      and(
        eq(member.id, memberId),
        eq(member.workspaceId, workspaceId),
        isNull(member.userId),
        isNull(member.agentId),
      ),
    )
    .get();
  if (!person) throw new AppError("NOT_FOUND", "api:errors.orgMemberUnknown");
  return codeFor(db, workspaceId, person.id);
}

/** The name of a member without an account; undefined for anyone else. */
export function personName(db: Database, memberId: string): string | undefined {
  const row = db
    .select({ name: member.displayName, userId: member.userId })
    .from(member)
    .where(eq(member.id, memberId))
    .get();
  return row && row.userId === null ? (row.name ?? undefined) : undefined;
}
