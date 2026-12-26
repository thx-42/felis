import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Tabs } from "../kit/controls.tsx";
import { useDesktop } from "../kit/device.ts";
import { PageHead } from "../kit/page.tsx";
import { MemoryTab } from "../memory/memory-tab.tsx";
import { SessionsTab } from "../sessions/sessions-tab.tsx";
import { SpacePage } from "../shell/space-page.tsx";
import { useSpace } from "../space/queries.ts";
import { AddFiles } from "./add-files.tsx";
import { DossiersTab } from "./dossiers-tab.tsx";
import { FilesTab } from "./files-tab.tsx";
import { LinksView } from "./links-view.tsx";
import { NotesTab } from "./notes-tab.tsx";
import { SkillsTab } from "./skills-tab.tsx";

const shownTabs = [
  "files",
  "links",
  "dossiers",
  "notes",
  "memory",
  "skills",
] as const;
/** Old sessions have their own place in the messages: this one only answers a search. */
const tabs = [...shownTabs, "sessions"] as const;
export type LibraryTab = (typeof tabs)[number];

type LibraryProps = {
  workspaceId: string;
  tab: LibraryTab;
  note: string | undefined;
  file?: string | undefined;
  agent?: string | undefined;
  skill: string | undefined;
  q?: string | undefined;
};

function OpenTab(props: LibraryProps) {
  const { workspaceId, tab, note, file, agent, skill, q } = props;
  switch (tab) {
    case "sessions":
      return <SessionsTab key={q} workspaceId={workspaceId} searched={q} />;
    case "memory":
      return <MemoryTab workspaceId={workspaceId} />;
    case "skills":
      return <SkillsTab workspaceId={workspaceId} skill={skill} />;
    case "links":
      return <LinksView workspaceId={workspaceId} />;
    case "dossiers":
      return <DossiersTab workspaceId={workspaceId} />;
    case "files":
      return <FilesTab workspaceId={workspaceId} file={file} />;
    case "notes":
      return <NotesTab workspaceId={workspaceId} note={note} agent={agent} />;
  }
}

/** The second brain: files, their links, notes, the agents' memory and the skills (D-092). */
export function LibraryPage(props: LibraryProps) {
  const { workspaceId, tab, file, note, skill } = props;
  const { t } = useTranslation("rooms");
  const desktop = useDesktop();
  const own = useSpace()?.id === workspaceId;
  const navigate = useNavigate();
  const go = (next: LibraryTab) =>
    void navigate({
      to: "/w/$workspaceId/library",
      params: { workspaceId },
      search: { tab: next },
    });
  // What is opened takes the whole page; the list stays ready behind it.
  const sheet =
    (tab === "files" && file !== undefined) ||
    (tab === "notes" && note !== undefined) ||
    (tab === "skills" && skill !== undefined);
  const add =
    tab === "files" || tab === "links" || tab === "dossiers" ? (
      <AddFiles scope={workspaceId} round={!desktop} />
    ) : null;
  const views = (
    <Tabs
      className="m-library-tabs"
      label={t("library.tabsLabel")}
      value={tab === "sessions" ? "files" : tab}
      options={shownTabs.map((id) => ({ id, label: t(`library.tabs.${id}`) }))}
      onChange={(next) => go(next)}
    />
  );
  return (
    <SpacePage workspaceId={workspaceId} action={desktop || sheet ? null : add}>
      {sheet ? null : (
        <>
          <PageHead
            title={t("library.title")}
            text={own && !desktop ? t("library.private") : undefined}
            action={
              desktop ? (
                <>
                  {views}
                  {add}
                </>
              ) : null
            }
          />
          {desktop ? null : views}
        </>
      )}
      <OpenTab {...props} />
    </SpacePage>
  );
}
