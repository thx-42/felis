import type { SearchEntry, SearchIcon, SearchKind } from "./search-entries.ts";

export const contentKinds = [
  "sessions",
  "projects",
  "tasks",
  "agenda",
  "artifacts",
  "notes",
] as const;
export type ContentKind = (typeof contentKinds)[number];

/** What a workspace holds, as read from its own lists. */
export type Content = {
  sessions: { threadId: string; title: string; summary: string | null }[];
  projects: { id: string; name: string }[];
  tasks: { id: string; title: string; boardId: string; boardName: string }[];
  agenda: { id: string; title: string; description: string }[];
  artifacts: { id: string; title: string; threadId: string | null }[];
  notes: { path: string; title: string }[];
};

const icons: Record<ContentKind, SearchIcon> = {
  sessions: "messages",
  projects: "projects",
  tasks: "tasks",
  agenda: "agenda",
  artifacts: "artifacts",
  notes: "library",
};

type Found = { id: string; name: string; path: string; keywords: string[] };

/** Where each thing opens, and the other words that find it. */
function found(content: Partial<Content>): Record<ContentKind, Found[]> {
  const at = encodeURIComponent;
  return {
    sessions: (content.sessions ?? []).map((entry) => ({
      id: entry.threadId,
      name: entry.title,
      path: `t/${at(entry.threadId)}`,
      keywords: entry.summary ? [entry.summary] : [],
    })),
    projects: (content.projects ?? []).map((entry) => ({
      id: entry.id,
      name: entry.name,
      path: `code?project=${at(entry.id)}`,
      keywords: [],
    })),
    tasks: (content.tasks ?? []).map((entry) => ({
      id: entry.id,
      name: entry.title,
      path: `tasks?board=${at(entry.boardId)}&card=${at(entry.id)}`,
      keywords: [entry.boardName],
    })),
    agenda: (content.agenda ?? []).map((entry) => ({
      id: entry.id,
      name: entry.title,
      path: "agenda",
      keywords: [entry.description],
    })),
    artifacts: (content.artifacts ?? []).map((entry) => ({
      id: entry.id,
      name: entry.title,
      path: entry.threadId
        ? `t/${at(entry.threadId)}?artifact=${at(entry.id)}`
        : "artifacts",
      keywords: [],
    })),
    notes: (content.notes ?? []).map((entry) => ({
      id: entry.path,
      name: entry.title,
      path: `library?tab=notes&note=${at(entry.path)}`,
      keywords: [entry.path],
    })),
  };
}

/** Sessions, projects, tasks, events, artifacts and notes, as search results. */
export function contentEntries(
  workspace: { id: string; name: string },
  content: Partial<Content>,
  labels: Record<SearchKind & ContentKind, string>,
): SearchEntry[] {
  const lists = found(content);
  return contentKinds.flatMap((kind) =>
    lists[kind].map((entry) => ({
      id: `${kind}:${workspace.id}:${entry.id}`,
      kind,
      crumbs: [workspace.name, labels[kind], entry.name],
      href: `/w/${encodeURIComponent(workspace.id)}/${entry.path}`,
      keywords: entry.keywords,
      icon: icons[kind],
    })),
  );
}
