import type { Project, ProjectSession } from "@felis/shared";

export type Starter = "bug" | "feature" | "explore";

/** What the code space shows in its middle. */
export type Target =
  /** The blank request it opens on, for a project when one is asked for. */
  | {
      view: "home";
      project: Project | undefined;
      session: undefined;
      cardId: string | undefined;
      starter: Starter | undefined;
    }
  /** Every project, archived ones included. */
  | { view: "projects"; project: undefined; session: undefined }
  | { view: "overview"; project: Project; session: undefined }
  | { view: "chat"; project: Project; session: undefined }
  | { view: "session"; project: Project; session: ProjectSession };

/** The code space's address, read. */
export type CodeSearch = {
  project?: string | undefined;
  session?: string | undefined;
  view?: "chat" | "new" | "projects" | undefined;
  card?: string | undefined;
  starter?: Starter | undefined;
};

/**
 * What an address shows; undefined while the lists it names are still read, so
 * that a conversation never flashes its project's page first.
 */
export function targetOf(
  search: CodeSearch,
  projects: readonly Project[] | undefined,
  sessions: readonly ProjectSession[] | undefined,
): Target | undefined {
  const home = (project: Project | undefined): Target => ({
    view: "home",
    project,
    session: undefined,
    cardId: search.card,
    starter: search.starter,
  });
  if (search.project === undefined) {
    return search.view === "projects"
      ? { view: "projects", project: undefined, session: undefined }
      : home(undefined);
  }
  if (projects === undefined) return undefined;
  const project = projects.find((entry) => entry.id === search.project);
  if (project === undefined) return home(undefined);
  if (search.session !== undefined) {
    if (sessions === undefined) return undefined;
    const session = sessions.find((entry) => entry.id === search.session);
    if (session !== undefined) return { view: "session", project, session };
  }
  if (search.view === "new") return home(project);
  return {
    view: search.view === "chat" ? "chat" : "overview",
    project,
    session: undefined,
  };
}

/** Where one can go from the code space. */
export type CodeNav = {
  /** The blank request the code space opens on (slice 33). */
  onHome: () => void;
  /** Every project, archived ones included. */
  onProjects: () => void;
  onOpen: (session: ProjectSession) => void;
  onProject: (project: Project) => void;
  onChat: (project: Project) => void;
  onNew: (project: Project, cardId?: string, starter?: Starter) => void;
};
