import type { Project } from "@felis/shared";

const key = (workspaceId: string) => `felis.codeProject.${workspaceId}`;

/** The project last worked in here, so that the next request starts there. */
export function readLastProject(
  workspaceId: string,
  storage: Storage | undefined = globalThis.localStorage,
): string | undefined {
  return storage?.getItem(key(workspaceId)) ?? undefined;
}

export function writeLastProject(
  workspaceId: string,
  projectId: string,
  storage: Storage | undefined = globalThis.localStorage,
): void {
  storage?.setItem(key(workspaceId), projectId);
}

/** The project a request is for before anyone picks: the last one, then the one used last. */
export function defaultProject(
  projects: readonly Project[],
  lastId: string | undefined,
): Project | undefined {
  return (
    projects.find((project) => project.id === lastId) ??
    projects.toSorted((a, b) =>
      (b.lastActiveAt ?? "").localeCompare(a.lastActiveAt ?? ""),
    )[0]
  );
}
