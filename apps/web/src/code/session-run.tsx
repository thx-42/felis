import { type Project, projectRunCommandSchema } from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { api } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { useStartProject } from "../projects/queries.ts";
import { errorText } from "../settings/errors.ts";
import { askLaunch, stopLaunch, useLaunch } from "./run-store.ts";

/**
 * « Lancer » in a conversation's header: wakes the project if it sleeps, then
 * runs its command in the terminal, where its output shows; then « Arrêter ».
 */
export function SessionRunButton({
  workspaceId,
  project,
  onTerminal,
}: {
  workspaceId: string;
  project: Project;
  onTerminal: () => void;
}) {
  const { t } = useTranslation("projects");
  const wake = useStartProject(workspaceId);
  const launch = useLaunch(project.id);
  const running = launch !== undefined && project.state === "running";
  const start = useMutation({
    mutationFn: async () => {
      if (project.state !== "running") await wake.mutateAsync(project.id);
      const { command } = await api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(project.id)}/run-command`,
        projectRunCommandSchema,
      );
      if (command === null) throw new Error(t("code.run.none"));
      return command;
    },
    onSuccess: (command) => {
      askLaunch(project.id, command);
      onTerminal();
    },
  });
  const busy =
    start.isPending ||
    project.state === "starting" ||
    project.state === "stopping";
  const label = t(running ? "run.stop" : "run.start");
  return (
    <>
      <button
        type="button"
        className={cn("m-bt m-sm m-code-runbtn", !running && "m-go")}
        aria-label={label}
        title={running ? `${label} (${launch.command})` : label}
        disabled={busy}
        onClick={() => {
          if (running) stopLaunch(project.id);
          else start.mutate();
        }}
      >
        <Icon name={running ? "pause" : "play"} />
        <span>{label}</span>
      </button>
      {start.error === null ? null : (
        <span role="alert" className="m-code-err">
          {start.error.message || errorText(start.error)}
        </span>
      )}
    </>
  );
}
