import type { Project, ProjectSession } from "@felis/shared";

export type ProjectWithSessions = {
  project: Project;
  sessions: readonly ProjectSession[];
};

export type Placed = { project: Project; session: ProjectSession };

const waits = (session: ProjectSession) =>
  session.state === "active" && session.activity === "waiting";

/**
 * The list on the left: what waits for the person first, whatever the
 * project, then each project's conversations, the finished ones apart.
 */
export function groupSessions(all: readonly ProjectWithSessions[]): {
  waiting: Placed[];
  groups: {
    project: Project;
    active: ProjectSession[];
    ended: ProjectSession[];
  }[];
} {
  return {
    waiting: all.flatMap(({ project, sessions }) =>
      sessions.filter(waits).map((session) => ({ project, session })),
    ),
    groups: all.map(({ project, sessions }) => ({
      project,
      active: sessions.filter(
        (session) => session.state === "active" && !waits(session),
      ),
      ended: sessions.filter((session) => session.state !== "active"),
    })),
  };
}

const rank = { waiting: 0, working: 1, idle: 2 } as const;

/** What to pick up again: what waits, what is at work, then the newest. */
export function resumeCards(
  all: readonly ProjectWithSessions[],
  count = 3,
): Placed[] {
  return all
    .flatMap(({ project, sessions }) =>
      sessions
        .filter((session) => session.state === "active")
        .map((session) => ({ project, session })),
    )
    .sort(
      (a, b) =>
        rank[a.session.activity] - rank[b.session.activity] ||
        b.session.createdAt.localeCompare(a.session.createdAt),
    )
    .slice(0, count);
}
