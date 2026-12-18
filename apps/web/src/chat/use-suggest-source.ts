import type { SidebarMember } from "@felis/shared";
import { useArtifacts } from "../artifacts/queries.ts";
import { useCardIndex } from "../board/board-queries.ts";
import { type LibraryScope, useNoteChoices } from "../library/queries.ts";
import { useOrg } from "../org/org-queries.ts";
import { useProjects } from "../projects/queries.ts";
import { useMachineList } from "../settings/machines-queries.ts";
import { isNightly } from "../updates/nightly.tsx";
import type { SuggestSource } from "./mention-menu.tsx";
import { useWorkspaceFiles } from "./uploads.ts";

/** Everything the @ and # menus can name in a workspace, and its files. */
export function useSuggestSource(
  workspaceId: string,
  present: readonly SidebarMember[],
  noteScope?: LibraryScope,
) {
  const files = useWorkspaceFiles(workspaceId).data;
  const groups = useOrg(workspaceId).data?.groups;
  const artifacts = useArtifacts(workspaceId).data?.artifacts;
  const cards = useCardIndex(workspaceId).data?.cards;
  const projects = useProjects(workspaceId).data?.projects;
  const notes = useNoteChoices(noteScope ?? workspaceId).data?.notes;
  const nightly = isNightly();
  const admin = useMachineList(nightly).data != null;
  const source: SuggestSource = {
    workspaceId,
    members: present,
    files: files ?? [],
    groups,
    artifacts: artifacts ?? [],
    cards: cards ?? [],
    projects: projects ?? [],
    notes: notes ?? [],
    devtools: nightly && admin,
  };
  return { files, source };
}
