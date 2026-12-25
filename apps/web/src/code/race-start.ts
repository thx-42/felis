import type { Project, ProjectSession } from "@felis/shared";
import { useStartProject } from "../projects/queries.ts";
import { errorText } from "../settings/errors.ts";
import { type RaceChoice, runRace } from "./race-run.ts";
import { setRace } from "./race-store.ts";
import { useCreateSession } from "./sessions-queries.ts";
import { draftTitle, sendFirstMessage } from "./start-session.ts";

type RaceInput = {
  text: string;
  files: readonly File[];
  agentMemberId: string;
  choices: readonly RaceChoice[];
  cardId?: string | undefined;
};

/** Sends the same request to several responders, each in its own conversation. */
export function useStartRace(
  workspaceId: string,
  project: Project,
  onCreated: (session: ProjectSession) => void,
) {
  const create = useCreateSession(workspaceId, project.id);
  const power = useStartProject(workspaceId);
  const start = async (input: RaceInput): Promise<void> => {
    if (project.state !== "running") await power.mutateAsync(project.id);
    const result = await runRace(
      { ...input, title: draftTitle(input.text) },
      {
        createSession: (body) => create.mutateAsync(body),
        sendFirst: (session, text, files) =>
          sendFirstMessage(session.threadId, text, files),
        explain: errorText,
      },
    );
    setRace({
      workspaceId,
      projectId: project.id,
      startedAt: Date.now(),
      runners: result.runners,
      missed: result.missed,
    });
    const first = result.sessions[0];
    if (first !== undefined) onCreated(first);
  };
  return { start, busy: create.isPending || power.isPending };
}

/** The race button's handler, or none while no editor can take the request. */
export function useRaceSubmit(
  race: ReturnType<typeof useStartRace>,
  input: {
    text: string;
    files: readonly File[];
    agentMemberId: string | undefined;
    clear: () => void;
    cardId?: string | undefined;
  },
) {
  const { text, files, agentMemberId, clear, cardId } = input;
  if (agentMemberId === undefined) return undefined;
  return async (choices: readonly RaceChoice[]): Promise<void> => {
    await race.start({
      text,
      files,
      agentMemberId,
      choices,
      ...(cardId === undefined ? {} : { cardId }),
    });
    clear();
  };
}
