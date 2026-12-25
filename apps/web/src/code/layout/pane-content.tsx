import type { Project, ProjectSession } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useInbox } from "../../chat/composer-inbox.ts";
import { screenUrl, useWorkspaceComputers } from "../../computer/queries.ts";
import { Screen } from "../../computer/screen.tsx";
import { BrowserView } from "../../projects/ide/browser-panel.tsx";
import { CodeMain } from "../code-main.tsx";
import { ProjectOff } from "../project-off.tsx";
import { SessionDiff } from "../session-diff.tsx";
import { SessionEditor } from "../session-editor.tsx";
import { SessionTerminal } from "../session-terminal.tsx";
import type { CodeNav, Target } from "../target.ts";
import type { PaneKind } from "./pane-tree.ts";

/** The screen of an agent awake in the workspace, the one at work first. */
function VmPane({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("projects");
  const awake = (useWorkspaceComputers(workspaceId).data?.computers ?? [])
    .flatMap((computer) =>
      computer.agents.map((agent) => ({ ...agent, computerId: computer.id })),
    )
    .filter((agent) => agent.activity !== null);
  const shown = awake.find((agent) => agent.state === "working") ?? awake[0];
  if (shown === undefined) {
    return <p className="m-emp m-code-pad">{t("code.layout.noVm")}</p>;
  }
  return (
    <Screen url={screenUrl(shown)} control={false} className="h-full w-full" />
  );
}

/** What a pane shows for its kind. Tools need the project on: otherwise its switch. */
export function PaneContent({
  kind,
  workspaceId,
  project,
  session,
  target,
  nav,
}: {
  kind: PaneKind;
  workspaceId: string;
  project: Project;
  session: ProjectSession | undefined;
  target: Target;
  nav: CodeNav;
}) {
  const { t } = useTranslation("projects");
  const inbox = useInbox();
  if (kind === "chat") {
    return <CodeMain workspaceId={workspaceId} target={target} nav={nav} />;
  }
  if (kind === "vm") return <VmPane workspaceId={workspaceId} />;
  if (kind === "diff") {
    return session === undefined ? (
      <p className="m-emp m-code-pad">{t("code.layout.noReview")}</p>
    ) : (
      <SessionDiff
        key={session.id}
        workspaceId={workspaceId}
        session={session}
        active
      />
    );
  }
  if (project.state !== "running") {
    return <ProjectOff workspaceId={workspaceId} projectId={project.id} />;
  }
  if (kind === "browser") {
    return (
      <BrowserView
        workspaceId={workspaceId}
        projectId={project.id}
        onElement={(text, label) => inbox?.attach({ label, text })}
      />
    );
  }
  if (kind === "code") {
    return (
      <SessionEditor
        workspaceId={workspaceId}
        projectId={project.id}
        folder={session?.path ?? "/workspace"}
      />
    );
  }
  return (
    <SessionTerminal workspaceId={workspaceId} projectId={project.id} visible />
  );
}
