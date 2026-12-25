import { type RefObject, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useInbox } from "../chat/composer-inbox.ts";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { TerminalView } from "../projects/ide/terminal-view.tsx";
import type { TerminalSender } from "../projects/ide/use-terminals.ts";
import { launchEnded, launched, useLaunch } from "./run-store.ts";
import { useProjectTasks } from "./tasks-queries.ts";

type ShellTab = { id: string; number: number };

function TerminalTabs({
  tabs,
  active,
  onActive,
  onAdd,
}: {
  tabs: readonly ShellTab[];
  active: string;
  onActive: (id: string) => void;
  onAdd: () => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <>
      <div
        className="m-sgm"
        role="tablist"
        aria-label={t("code.terminal.tabs")}
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={tab.id === active}
            className={cn(tab.id === active && "m-on")}
            onClick={() => onActive(tab.id)}
          >
            {t("code.terminal.tab", { n: tab.number })}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="m-ig"
        aria-label={t("code.terminal.newTab")}
        title={t("code.terminal.newTab")}
        onClick={onAdd}
      >
        <Icon name="plus" />
      </button>
    </>
  );
}

function TaskBar({
  workspaceId,
  projectId,
  visible,
  onRun,
}: {
  workspaceId: string;
  projectId: string;
  visible: boolean;
  onRun: (command: string) => void;
}) {
  const { t } = useTranslation("projects");
  const tasks = useProjectTasks(workspaceId, projectId, visible).data ?? [];
  if (tasks.length === 0) return null;
  return (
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
          onClick={() => onRun(`${task.command}\n`)}
        >
          ▷ {task.name}
        </button>
      ))}
    </div>
  );
}

/** « Lancer » waits for a shell: the one in sight runs its command once ready. */
function useLaunchedShell(
  projectId: string,
  active: string,
  senders: RefObject<Map<string, TerminalSender>>,
) {
  const [connected, setConnected] = useState(0);
  const launch = useLaunch(projectId);
  const launchedIn = useRef<string>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `connected` says a shell is ready.
  useEffect(() => {
    if (launch === undefined || launch.stop !== undefined) return;
    const send = senders.current.get(active);
    if (send === undefined) return;
    send(`${launch.command}\n`);
    launchedIn.current = active;
    // Ctrl-C, as one would press it there.
    launched(projectId, () => send("\u0003"));
  }, [launch, active, connected, projectId, senders]);
  return {
    /** A shell opened, or went away with what it ran. */
    changed(tab: string, open: boolean) {
      if (open) setConnected((count) => count + 1);
      else if (tab === launchedIn.current) launchEnded(projectId);
    },
  };
}

/**
 * Several shells in one panel, with the project's tasks above them; « Joindre
 * la sortie » adds the active shell's text to the message being written.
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
  const inbox = useInbox();
  const [tabs, setTabs] = useState<ShellTab[]>([{ id: "1", number: 1 }]);
  const [active, setActive] = useState("1");
  const next = useRef(2);
  const senders = useRef(new Map<string, TerminalSender>());
  const readers = useRef(new Map<string, () => string>());
  const launch = useLaunchedShell(projectId, active, senders);
  const addTab = () => {
    const number = next.current;
    next.current += 1;
    const id = String(number);
    setTabs((now) => [...now, { id, number }]);
    setActive(id);
  };
  const attachOutput = () => {
    const output = readers.current.get(active)?.() ?? "";
    if (output === "" || inbox === undefined) return;
    inbox.attach({
      label: t("code.terminal.outputLabel"),
      text: output,
    });
  };
  return (
    <div className="m-code-term">
      <div className="m-flx m-code-termbar">
        <TerminalTabs
          tabs={tabs}
          active={active}
          onActive={setActive}
          onAdd={addTab}
        />
        <span className="m-gr" />
        <button
          type="button"
          className="m-bt m-sm"
          disabled={inbox === undefined}
          onClick={attachOutput}
        >
          {t("code.terminal.attach")}
        </button>
      </div>
      <TaskBar
        workspaceId={workspaceId}
        projectId={projectId}
        visible={visible}
        onRun={(command) => senders.current.get(active)?.(command)}
      />
      <div className="m-code-termhost">
        {tabs.map((tab) => (
          <TerminalView
            key={tab.id}
            workspaceId={workspaceId}
            projectId={projectId}
            visible={active === tab.id}
            onConnected={(sender) => {
              if (sender === null) senders.current.delete(tab.id);
              else senders.current.set(tab.id, sender);
              launch.changed(tab.id, sender !== null);
            }}
            onReady={(read) => {
              if (read === null) readers.current.delete(tab.id);
              else readers.current.set(tab.id, read);
            }}
          />
        ))}
      </div>
    </div>
  );
}
