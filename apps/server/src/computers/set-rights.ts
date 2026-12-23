import type { AgentHeader } from "@felis/shared";
import { readAgentFile } from "../agents/agent-store.ts";
import { changeAgentFile } from "../agents/change-agent-file.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { grantBrowser, workspaceAgents } from "../mcp/grants.ts";
import { assertUnlocked } from "../roles/role-guard.ts";
import type { createVault } from "../vault/vault.ts";
import { allowedComputers } from "./rights.ts";
import type { Computers } from "./service.ts";

type Deps = {
  db: Database;
  vault: ReturnType<typeof createVault>;
  computers: Computers | undefined;
};

/** What each agent of a workspace may use, among `all` its computers. */
export async function agentRights(
  db: Database,
  workspaceId: string,
  all: readonly string[],
) {
  return Promise.all(
    workspaceAgents(db, workspaceId).map(async (row) => {
      const { header } = await readAgentFile(row.path);
      const { agentId, memberId } = row;
      return { agentId, memberId, allowed: allowedComputers(header, all) };
    }),
  );
}

/**
 * A human gives or takes the computers of an agent: its file then names
 * them. Without any left it has no computer; its first brings the browser.
 */
export async function writeComputers(
  deps: Deps,
  input: {
    workspaceId: string;
    memberId: string;
    path: string;
    /** The ones it has from now on, given what its file says. */
    computers: (header: AgentHeader) => readonly string[];
  },
): Promise<void> {
  let list: string[] = [];
  let isFirst = false;
  await changeAgentFile(input.path, (file) => {
    const { computer: had, computers: before, ...rest } = file.header;
    list = [...input.computers(file.header)];
    isFirst = had !== true && list.length > 0;
    const same =
      (had === true) === list.length > 0 &&
      before?.length === list.length &&
      list.every((id) => before?.includes(id));
    if (same) return file;
    assertUnlocked(deps.db, input.workspaceId, input.memberId);
    return {
      ...file,
      header: {
        ...rest,
        ...(list.length > 0 && { computer: true as const, computers: list }),
      },
    };
  });
  if (isFirst) {
    await grantBrowser(deps.db, deps.vault, input.workspaceId, input.path);
  }
  deps.computers?.restrict(input.memberId, list);
}

export async function setComputerRight(
  deps: Deps,
  input: {
    workspaceId: string;
    computerId: string;
    agentId: string;
    allowed: boolean;
    all: readonly string[];
  },
): Promise<void> {
  const found = workspaceAgents(deps.db, input.workspaceId).find(
    (row) => row.agentId === input.agentId,
  );
  if (!found) throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  await writeComputers(deps, {
    workspaceId: input.workspaceId,
    memberId: found.memberId,
    path: found.path,
    computers: (header) => {
      const others = allowedComputers(header, input.all).filter(
        (id) => id !== input.computerId,
      );
      return input.allowed ? [...others, input.computerId] : others;
    },
  });
}
