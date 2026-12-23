import type {
  CreateProjectSession,
  ProjectSession,
  SessionResponder,
} from "@felis/shared";

/** One responder taking part in a race, as the person picked it. */
export type RaceChoice = { responder: SessionResponder; label: string };

/** One conversation of a race, kept to find it again in the list. */
export type RaceRunner = {
  sessionId: string;
  label: string;
  responder: SessionResponder;
};

/** A responder that could not start, and why. */
export type RaceMiss = { label: string; message: string };

export type RacePlan = {
  text: string;
  files: readonly File[];
  agentMemberId: string;
  cardId?: string | undefined;
  title: string;
  choices: readonly RaceChoice[];
};

export type RaceDeps = {
  createSession: (body: CreateProjectSession) => Promise<ProjectSession>;
  sendFirst: (
    session: ProjectSession,
    text: string,
    files: readonly File[],
  ) => Promise<void>;
  explain: (error: unknown) => string;
};

/** What one conversation of the race asks the server to open. */
export function raceSessionBody(
  plan: RacePlan,
  choice: RaceChoice,
): CreateProjectSession {
  return {
    agentMemberId: plan.agentMemberId,
    ownBranch: true,
    title: plan.title,
    responder: choice.responder,
    ...(plan.cardId === undefined ? {} : { cardId: plan.cardId }),
  };
}

/**
 * One request in, several conversations out: each responder gets its own
 * conversation and branch, and the same words and files. Sequential so the
 * repository creates one worktree at a time. One that cannot start does not
 * stop the others; when none can, the first reason is thrown.
 */
export async function runRace(
  plan: RacePlan,
  deps: RaceDeps,
): Promise<{
  sessions: ProjectSession[];
  runners: RaceRunner[];
  missed: RaceMiss[];
}> {
  if (plan.choices.length < 2) {
    throw new Error("A race needs at least two responders");
  }
  const sessions: ProjectSession[] = [];
  const runners: RaceRunner[] = [];
  const missed: RaceMiss[] = [];
  let reason: unknown;
  for (const choice of plan.choices) {
    try {
      const session = await deps.createSession(raceSessionBody(plan, choice));
      await deps.sendFirst(session, plan.text, plan.files);
      sessions.push(session);
      runners.push({
        sessionId: session.id,
        label: choice.label,
        responder: choice.responder,
      });
    } catch (error) {
      reason ??= error;
      missed.push({ label: choice.label, message: deps.explain(error) });
    }
  }
  if (sessions.length === 0) throw reason;
  return { sessions, runners, missed };
}
