import type { AgentFile } from "@felis/shared";
import { rosterNote } from "../agents/roster.ts";
import { isOwnPrivateThread } from "../agents/seat.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { memoryBlock } from "../memory/memory-note.ts";
import { peopleNote } from "../people/card-context.ts";
import { workspaceSkills } from "../skills/use-skill.ts";
import { interruptedNote } from "./cli-prompt.ts";
import { computerNote } from "./computer-note.ts";
import type { ExecuteDeps, Job, RunMcp } from "./execute.ts";
import { joinedImages } from "./images.ts";
import { unreachableNote } from "./mcp-run.ts";
import { mentionedExtras } from "./mentioned.ts";
import { projectsNote, projectsOfRun } from "./project-actions.ts";
import { projectThreadNote } from "./project-thread-note.ts";

/** What a CLI turn's prompt is built from, whatever the subscription. */
export async function cliBase(
  deps: ExecuteDeps,
  job: Job,
  input: { file: AgentFile; answer: string | undefined; mcp: RunMcp },
) {
  const { mcp, ...rest } = input;
  const locale = workspaceLocale(deps.db, job.workspaceId);
  return {
    ...job,
    ...rest,
    instructionNote: [
      unreachableNote(mcp.unreachable, locale),
      computerNote(
        input.file.header,
        { online: deps.computers !== undefined, offered: mcp.offered },
        locale,
      ),
      await rosterNote(deps.db, job, locale),
      projectsNote(projectsOfRun(deps, job), locale),
      await projectThreadNote(deps, job, locale),
      memoryBlock(
        deps.db,
        { ...job, outside: isOwnPrivateThread(deps.db, job.threadId) },
        locale,
      ),
    ]
      .filter(Boolean)
      .join("\n"),
    note: [interruptedNote(deps.db, job), peopleNote(deps.db, job, locale)]
      .filter(Boolean)
      .join("\n"),
    skills: await workspaceSkills({ ...deps, ...job }),
    extras: await mentionedExtras({ ...deps, ...job }, job.threadId),
    images: await joinedImages(deps, job.threadId),
  };
}
