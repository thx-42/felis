import type { Locale } from "@felis/shared";
import {
  chiefToolNames,
  createAgentTool,
  retireAgentTool,
  updateAgentTool,
} from "../agents/chief-tools.ts";
import { editSelfTool, editSelfToolName } from "../agents/edit-self.ts";
import { messageAgentTool } from "../agents/message-agent.ts";
import { actsForOwner } from "../agents/personal-guard.ts";
import {
  artifactTool,
  artifactToolNames,
} from "../artifacts/artifact-tools.ts";
import { boardTool, boardToolNames } from "../board/board-tools.ts";
import { scheduleCardWakes } from "../board/card-wakes.ts";
import { roomTool, roomToolNames } from "../chat/room-tools.ts";
import { AppError } from "../errors.ts";
import { goalTeamToolNames, goalToolNames } from "../goals/goal-tool-input.ts";
import { goalTool, isGoalTool } from "../goals/goal-tools.ts";
import { diagnoseTool, diagnoseToolName } from "../health/diagnose-tool.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { libraryTool, libraryToolNames } from "../library/library-tools.ts";
import {
  memorySummary,
  memoryTool,
  memoryToolNames,
} from "../memory/memory-tools.ts";
import { peopleTool, peopleToolNames } from "../people/card-tools.ts";
import { eventTool, eventToolNames } from "../proactive/event-tools.ts";
import { moveOutputTool } from "../proactive/move-output-tool.ts";
import { sessionTool, sessionToolNames } from "../proactive/session-tools.ts";
import { wakeupTool } from "../proactive/wakeup-tool.ts";
import {
  draftWorkflowTool,
  listWorkflowsTool,
  readWorkflowTool,
} from "../proactive/workflow-tools.ts";
import {
  askSpacesTool,
  askSpacesToolName,
} from "../representative/ask-spaces.ts";
import { roleTool, roleToolName } from "../roles/role-tools.ts";
import { listSecretsTool, secretToolName } from "../secrets/secret-tools.ts";
import { listSkillsTool, useSkill } from "../skills/use-skill.ts";
import { writeSkillTool } from "../skills/write-skill.ts";
import { webTool, webToolNames } from "../web/web-tools.ts";
import { cut } from "./computer-tools.ts";
import type { ExecuteDeps, Job, ToolRequest } from "./execute.ts";
import type { McpRunTool } from "./mcp-catalog.ts";
import { findTools, findToolsName } from "./mcp-specs.ts";
import { postText } from "./pause.ts";
import {
  callsByModelId,
  completeCall,
  failCall,
  recordCall,
} from "./tool-calls.ts";
import { toolTouched } from "./touched.ts";

export function isLookup(name: string): boolean {
  return [
    "list_skills",
    "use_skill",
    editSelfToolName,
    "write_skill",
    "list_workflows",
    "read_workflow",
    "draft_workflow",
    "message_agent",
    "move_workflow_output",
    "schedule_wakeup",
    ...eventToolNames,
    ...chiefToolNames,
    roleToolName,
    ...memoryToolNames,
    ...webToolNames,
    secretToolName,
    diagnoseToolName,
    askSpacesToolName,
    ...libraryToolNames,
    ...peopleToolNames,
    ...boardToolNames,
    ...roomToolNames,
    ...sessionToolNames,
    ...artifactToolNames,
    ...goalToolNames,
    ...goalTeamToolNames,
    findToolsName,
  ].includes(name);
}

/** The word of a lookup its line shows: the skill, or what is searched. */
function summaryOf(input: unknown): string {
  if (typeof input !== "object" || input === null) return "";
  const { name, query, id, to, text, path, title, artifact, url } = input as {
    title?: unknown;
    url?: unknown;
    artifact?: unknown;
    path?: unknown;
    text?: unknown;
    name?: unknown;
    query?: unknown;
    id?: unknown;
    to?: unknown;
  };
  const found =
    title ??
    url ??
    artifact ??
    name ??
    path ??
    text ??
    query ??
    id ??
    (typeof to === "string" ? `@${to}` : to);
  return typeof found === "string" ? found.slice(0, 200) : "";
}

type Where = { deps: ExecuteDeps; job: Job; offered: McpRunTool[] };

function runSessionTool(where: Where, call: ToolRequest) {
  return sessionTool(
    {
      ...where.deps,
      ...where.job,
      resumeThread: (threadId, agentMemberId) => {
        where.deps.peers
          ?.work(threadId, agentMemberId)
          .catch((err: unknown) => {
            where.deps.logger?.error({ err, threadId }, "idle resume failed");
          });
      },
    },
    call.toolName,
    call.input,
  );
}

// The call's row, so what it changes in felis is logged against it.
async function answer(
  { deps, job, offered }: Where,
  call: ToolRequest,
  locale: Locale,
  toolCallId: string,
) {
  const name = call.toolName;
  if (name === findToolsName)
    return { text: findTools(offered, call.input, locale), failed: false };
  const where = { ...deps, ...job, toolCallId };
  if (name === "list_skills") return listSkillsTool(where);
  if (name === "write_skill") return writeSkillTool(where, call.input);
  if (name === "list_workflows") return listWorkflowsTool(where);
  if (name === "read_workflow") return readWorkflowTool(where, call.input);
  // Offered or not, a stranger's run of a personal agent does neither.
  const managing = chiefToolNames.includes(name) || name === roleToolName;
  if (managing && !actsForOwner(deps.db, job)) {
    return {
      text: translate(locale, "runs:model.refusedByRule"),
      failed: true,
    };
  }
  if (name === roleToolName) return roleTool(where, call.input);
  if (name === "create_agent") return createAgentTool(where, call.input);
  if (name === "update_agent") return updateAgentTool(where, call.input);
  if (name === "retire_agent") return retireAgentTool(where, call.input);
  if (name === "schedule_wakeup") return wakeupTool(where, call.input);
  if (eventToolNames.includes(name)) {
    return eventTool(where, name, call.input);
  }
  if (name === editSelfToolName) return editSelfTool(where, call.input);
  if (name === secretToolName) return listSecretsTool(where);
  if (name === askSpacesToolName) return askSpacesTool(where, call.input);
  if (name === diagnoseToolName) return diagnoseTool(where);
  if (libraryToolNames.includes(name))
    return libraryTool(where, name, call.input);
  if (peopleToolNames.includes(name))
    return peopleTool(where, name, call.input);
  if (boardToolNames.includes(name)) {
    const done = boardTool(where, name, call.input);
    if (done.added && done.cardId) {
      const place = done.place ?? job;
      scheduleCardWakes(deps.db, {
        workspaceId: place.workspaceId,
        cardId: done.cardId,
        by: place.agentMemberId,
        assignees: done.added,
        reason: "assigned",
      });
    }
    return { text: done.text, failed: done.failed };
  }
  if (isGoalTool(name)) {
    return goalTool(where, name, call.input);
  }
  if (roomToolNames.includes(name)) {
    return roomTool(where, name, call.input);
  }
  if ((sessionToolNames as readonly string[]).includes(name)) {
    return runSessionTool({ deps, job, offered }, call);
  }
  if (artifactToolNames.includes(name)) {
    return artifactTool(where, name, call.input);
  }
  if (webToolNames.includes(name)) {
    return webTool(where, name, call.input);
  }
  if (memoryToolNames.includes(name)) {
    return memoryTool(where, name, call.input);
  }
  if (name === "move_workflow_output") {
    return moveOutputTool(where, call.input);
  }
  if (name === "message_agent") {
    return messageAgentTool(where, call.input);
  }
  if (name === "draft_workflow") {
    return draftWorkflowTool(where, call.input);
  }
  return useSkill(where, call.input);
}

/**
 * Reading a skill or searching one's tools: it changes nothing, and shows in
 * the conversation like any call. A resumed run reads the journaled answer.
 */
export async function runLookup(
  where: Where,
  call: ToolRequest,
): Promise<string> {
  const { deps, job } = where;
  const [known] = callsByModelId(deps.db, job.runId, [call.toolCallId]);
  if (known && known.resultText !== null) return known.resultText;
  const locale = workspaceLocale(deps.db, job.workspaceId);
  // Entering creation mode: the words that announce it show above it (D-125).
  if (call.toolName === "begin_artifact") postText(deps.db, job);
  const row = recordCall(deps.db, {
    runId: job.runId,
    threadId: job.threadId,
    callId: call.toolCallId,
    toolName: call.toolName,
    input: call.input,
    summary: memoryToolNames.includes(call.toolName)
      ? memorySummary({ ...deps, ...job }, call.input)
      : summaryOf(call.input),
    verdict: "allow",
  });
  toolTouched(deps, job, row.id);
  try {
    const result = await answer(where, call, locale, row.id);
    const { text, failed } = result;
    const shown =
      "display" in result && typeof result.display === "string"
        ? result.display
        : undefined;
    completeCall(deps.db, row.id, {
      forModel: text,
      display: shown ?? cut(text, locale),
      exitCode: null,
      failed,
    });
    return text;
  } catch (error) {
    // A refusal felis words itself is an answer: the agent reads it and goes on.
    if (error instanceof AppError) {
      const reason = deps.registry.mask(error.messageIn(locale));
      const text = translate(locale, "runs:model.callFailed", { reason });
      failCall(deps.db, row.id, text);
      return text;
    }
    failCall(
      deps.db,
      row.id,
      error instanceof Error ? error.name : "unknown error",
    );
    throw error;
  } finally {
    toolTouched(deps, job, row.id);
  }
}
