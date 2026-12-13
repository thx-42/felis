import type { Project, ProjectSession } from "@felis/shared";

/**
 * What the code space shows of a project: its figures, its own conversation,
 * one of its sessions, or the
 * blank page of a new one.
 */
export type Target =
  | { view: "overview"; project: Project; session: undefined }
  | { view: "chat"; project: Project; session: undefined }
  /** A session not yet opened: the first message opens it. */
  | { view: "new"; project: Project; session: undefined; cardId?: string }
  | { view: "session"; project: Project; session: ProjectSession };

/** Where one can go from the code space. */
export type CodeNav = {
  onOpen: (session: ProjectSession) => void;
  onProject: (project: Project) => void;
  onChat: (project: Project) => void;
  onNew: (project: Project, cardId?: string) => void;
};
