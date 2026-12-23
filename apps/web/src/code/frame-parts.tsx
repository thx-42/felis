import type { ProjectSession } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { useMachineNames } from "../projects/machine-name.ts";
import { useMachines } from "../projects/queries.ts";
import type { Target } from "./target.ts";

/** The title of the studio bar, and what sits under it in small mono. */
export function useFrameText(target: Target): { title: string; sub: string } {
  const { t } = useTranslation("projects");
  const machines = useMachines().data ?? [];
  const names = useMachineNames();
  const project = target.project;
  if (target.view === "session") {
    const branch = target.session.branch ?? target.session.baseBranch;
    return {
      title: target.session.title,
      sub: [project.name, branch].filter((part) => part !== "").join(", "),
    };
  }
  if (target.view === "overview") {
    const machine = machines.find((entry) => entry.id === project.machineId);
    return {
      title: project.name,
      sub: `${names.line(machine)}, ${t(`state.${project.state}`)}`,
    };
  }
  if (target.view === "new") {
    return { title: t("code.newSession"), sub: project.name };
  }
  return { title: project.name, sub: t("code.projectChat") };
}

/** The round way back from the studio to the code page. */
export function CodeBack({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("projects");
  return (
    <Link
      to="/w/$workspaceId/code"
      params={{ workspaceId }}
      search={{}}
      className="m-round"
      aria-label={t("code.back")}
      title={t("code.back")}
    >
      <Icon name="back" />
    </Link>
  );
}

/** The card a session works for, and the way to see it as an ordinary chat. */
export function SessionLinks({
  workspaceId,
  session,
  cardTitle,
}: {
  workspaceId: string;
  session: ProjectSession;
  cardTitle: string | undefined;
}) {
  const { t } = useTranslation("projects");
  return (
    <>
      {cardTitle === undefined ? null : (
        <Link
          to="/w/$workspaceId/tasks"
          params={{ workspaceId }}
          className="m-bt m-sm"
          title={t("code.card.linked")}
        >
          #{cardTitle}
        </Link>
      )}
      <Link
        to="/w/$workspaceId/t/$threadId"
        params={{ workspaceId, threadId: session.threadId }}
        className="m-bt m-sm"
      >
        {t("code.openAsChat")}
      </Link>
    </>
  );
}

/** The studio's title: the name, and a small line under it. */
export function StudioTitle({ title, sub }: { title: string; sub: string }) {
  return (
    <>
      <b>{title}</b>
      <small className="m-mono">{sub}</small>
    </>
  );
}

/** The actions of the code page: back to the space on a computer, and a new project. */
export function HomeAction({
  workspaceId,
  onNew,
}: {
  workspaceId: string;
  onNew: () => void;
}) {
  const { t } = useTranslation("projects");
  const desktop = useDesktop();
  return (
    <div className="m-flx">
      {desktop ? (
        <Link to="/w/$workspaceId" params={{ workspaceId }} className="m-bt">
          <Icon name="back" />
          {t("code.back")}
        </Link>
      ) : null}
      <button type="button" className="m-bt" onClick={onNew}>
        {t("code.newProject")}
      </button>
    </div>
  );
}
