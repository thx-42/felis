import type { GitCredentialAsk, Project } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { project } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { MachineLinks } from "../machines/machine-links.ts";
import type { ItemCrypto, StoredFields } from "../safe/fields.ts";
import { humanItemFields } from "../safe/human-items.ts";
import { toProject } from "./project-store.ts";

type Credential = { username: string; password: string };

export type GitAccessAsk = {
  askId: string;
  projectId: string;
  host: string;
  path: string | null;
  command: string;
  askedAt: Date;
};

export type GitPreApproval = {
  projectId: string;
  userId: string;
  host: string;
  path?: string | null;
};

export type GitAccess = {
  /** A container asks (from the link of `machineId`). */
  ask(machineId: string, ask: GitCredentialAsk): void;
  /** The asks of a project waiting for a human. */
  pending(projectId: string): GitAccessAsk[];
  /** A human allows once or refuses; the answer goes back to the container. */
  decide(
    projectId: string,
    askId: string,
    decision: { allow: boolean; userId: string },
  ): Promise<void>;
  /** The person just clicked Fetch, Pull or Push: the next matching ask within 60 s is allowed without asking. */
  preApprove(approval: GitPreApproval): void;
  /** Drops the pre-approval once the user-triggered Git command is over. */
  revokePreApprove(projectId: string, userId: string): void;
};

/** How long a click on Fetch, Pull or Push stands for the ask that follows (D-154). */
const approvalMs = 60_000;
/** The user name GitHub accepts with a token alone. */
const tokenUser = "x-access-token";

type Waiting = { ask: GitAccessAsk; timer: ReturnType<typeof setTimeout> };

type Approval = {
  until: number;
  userId: string;
  host: string;
  path: string | null;
};

function normalizeHost(host: string): string {
  return host.trim().toLowerCase();
}

function normalizePath(path: string | null | undefined): string | null {
  const cleaned = (path ?? "").trim().replace(/^\/+/, "");
  return cleaned === "" ? null : cleaned;
}

function matchesApproval(
  approval: Approval,
  request: GitCredentialAsk,
): boolean {
  return (
    approval.host === normalizeHost(request.host) &&
    approval.path === normalizePath(request.path)
  );
}

function approvalStore() {
  const approvals = new Map<string, Approval>();
  return {
    preApprove(approval: GitPreApproval): void {
      approvals.set(approval.projectId, {
        until: Date.now() + approvalMs,
        userId: approval.userId,
        host: normalizeHost(approval.host),
        path: normalizePath(approval.path),
      });
    },
    revoke(projectId: string, userId: string): void {
      const current = approvals.get(projectId);
      if (current?.userId === userId) approvals.delete(projectId);
    },
    take(projectId: string, request: GitCredentialAsk): Approval | undefined {
      const found = approvals.get(projectId);
      approvals.delete(projectId);
      if (found === undefined || found.until <= Date.now()) return undefined;
      return matchesApproval(found, request) ? found : undefined;
    },
  };
}

/** A login gives its user and password; a secret is `user:token` or a token alone. */
function credentialOf(fields: StoredFields): Credential {
  if (fields.kind === "login") {
    return {
      username: fields.username || tokenUser,
      password: fields.password,
    };
  }
  if (fields.kind !== "secret") {
    throw new AppError(
      "SECRET_NOT_FOUND",
      "common:errors.vault.secretNotFound",
    );
  }
  const value = fields.value;
  const colon = value.indexOf(":");
  if (colon <= 0) return { username: tokenUser, password: value };
  return {
    username: value.slice(0, colon),
    password: value.slice(colon + 1),
  };
}

function projectRow(db: Database, projectId: string): Project | undefined {
  const row = db.select().from(project).where(eq(project.id, projectId)).get();
  return row === undefined ? undefined : toProject(row);
}

/** The reference of a project's Git key in the vault, or null. */
export function gitKeyOf(target: Project): string | null {
  return target.source.credential ?? null;
}

type Deps = {
  db: Database;
  /** Opens the person's vault items (the vault itself). */
  vault: ItemCrypto;
  links: Pick<MachineLinks, "of">;
  logger: Logger;
  timeoutMs?: number;
};
type AskRef = { projectId: string; askId: string };

/** Sends the answer back to the container through its machine's spawner. */
function answerer(deps: Deps) {
  return async (
    machineId: string,
    ask: AskRef,
    credential: Credential | null,
  ): Promise<void> => {
    await deps.links.of(machineId).request({
      type: "project.git.answer",
      ...ask,
      credential,
    });
  };
}

/** Resolves the key now, for this ask only; refuses without one. */
function granter(deps: Deps, answer: ReturnType<typeof answerer>) {
  return async (
    target: Project,
    askId: string,
    userId: string,
  ): Promise<void> => {
    const ask = { projectId: target.id, askId };
    const ref = gitKeyOf(target);
    let credential: Credential | null = null;
    try {
      if (ref !== null) {
        // The key of the person who clicked, opened now, for this ask only (D-155).
        const fields = humanItemFields(
          { db: deps.db, crypto: deps.vault },
          { workspaceId: target.workspaceId, userId },
          ref,
        );
        credential = credentialOf(fields);
      }
    } catch (error) {
      await answer(target.machineId, ask, null);
      throw error;
    }
    await answer(target.machineId, ask, credential);
    deps.logger.info({ ...ask, allowed: credential !== null }, "Git access");
    if (credential === null) {
      throw new AppError(
        "GIT_NO_CREDENTIAL",
        "projects:errors.gitNoCredential",
      );
    }
  };
}

/** An answer sent without a caller to tell: its failure is logged. */
function sendLater(logger: Logger, work: Promise<void>, context: object): void {
  work.catch((error: unknown) =>
    logger.warn({ ...context, err: error }, "Git access answer failed"),
  );
}

/** Git credentials asked by projects' containers, each allowed by a click (D-154). */
export function createGitAccess(input: Deps): GitAccess {
  const { db, logger } = input;
  const timeoutMs = input.timeoutMs ?? 120_000;
  const waiting = new Map<string, Waiting>();
  const approvals = approvalStore();
  const answer = answerer(input);
  const grant = granter(input, answer);

  function ask(machineId: string, request: GitCredentialAsk): void {
    const { askId, projectId, host } = request;
    const context = { machineId, projectId, askId, host };
    const target = projectRow(db, projectId);
    if (target === undefined || target.machineId !== machineId) {
      logger.warn(context, "Git access asked for a project of another machine");
      sendLater(logger, answer(machineId, { projectId, askId }, null), context);
      return;
    }
    const approved = approvals.take(projectId, request);
    if (approved !== undefined) {
      sendLater(logger, grant(target, askId, approved.userId), context);
      return;
    }
    const timer = setTimeout(() => {
      if (!waiting.delete(askId)) return;
      logger.info(context, "Git access not answered in time");
      sendLater(logger, answer(machineId, { projectId, askId }, null), context);
    }, timeoutMs);
    timer.unref();
    const { command } = request;
    const path = request.path ?? null;
    waiting.set(askId, {
      ask: { askId, projectId, host, path, command, askedAt: new Date() },
      timer,
    });
    logger.info(context, "Git access waiting for a human");
  }

  async function decide(
    projectId: string,
    askId: string,
    decision: { allow: boolean; userId: string },
  ): Promise<void> {
    const found = waiting.get(askId);
    const target = projectRow(db, projectId);
    if (!found || found.ask.projectId !== projectId || !target) {
      throw new AppError("GIT_ASK_GONE", "projects:errors.gitAskGone");
    }
    waiting.delete(askId);
    clearTimeout(found.timer);
    if (decision.allow) return grant(target, askId, decision.userId);
    await answer(target.machineId, { projectId, askId }, null);
    logger.info({ projectId, askId }, "Git access refused");
  }

  return {
    ask,
    decide,
    pending: (projectId) =>
      [...waiting.values()]
        .map((entry) => entry.ask)
        .filter((entry) => entry.projectId === projectId)
        .sort((a, b) => a.askedAt.getTime() - b.askedAt.getTime()),
    preApprove: approvals.preApprove,
    revokePreApprove: approvals.revoke,
  };
}
