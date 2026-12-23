import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { TerminalView } from "../projects/ide/terminal-view.tsx";
import type { TerminalSender } from "../projects/ide/use-terminals.ts";
import { useProjectTasks } from "./tasks-queries.ts";

/**
 * The terminal, with the project's actions (`mise` tasks) above it: a click
 * types the command and runs it, as « Lancer » does (D-182).
 */
export function SessionTerminal({
  workspaceId,
  projectId,
  visible,
}: {
  workspaceId: string;
  projectId: string;
  visible: boolean;
}) {
  const { t } = useTranslation("projects");
  const sender = useRef<TerminalSender | null>(null);
  const tasks = useProjectTasks(workspaceId, projectId, visible).data ?? [];
  return (
    <div className="m-code-term">
      {tasks.length === 0 ? null : (
        <div
          role="toolbar"
          aria-label={t("code.actions")}
          className="m-flx m-code-termbar"
        >
          {tasks.map((task) => (
            <button
              key={task.name}
              type="button"
              className="m-bt m-sm m-mono"
              title={task.description || task.command}
              onClick={() => sender.current?.(`${task.command}\n`)}
            >
              ▷ {task.name}
            </button>
          ))}
        </div>
      )}
      <div className="m-code-termhost">
        <TerminalView
          workspaceId={workspaceId}
          projectId={projectId}
          visible={visible}
          onConnected={(next) => {
            sender.current = next;
          }}
        />
      </div>
    </div>
  );
}
