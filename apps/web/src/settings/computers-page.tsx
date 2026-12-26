import type { AgentSummary, WorkspaceComputer } from "@felis/shared";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { useWorkspaceComputers } from "../computer/queries.ts";
import { ScreenPanel } from "../computer/screen-panel.tsx";
import { useDmSender } from "../dms/use-dm-sender.ts";
import { SettingsPane } from "../manage/frame.tsx";
import { ToolPage } from "../shell/tool-page.tsx";
import { Button } from "../ui/button.tsx";
import { ComputerCard, ComputerFace } from "./computer-card.tsx";
import { ComputerDialog } from "./computer-dialog.tsx";
import { ComputerUsageSection } from "./computer-usage.tsx";
import { errorText } from "./errors.ts";
import { AddTile } from "./kit.tsx";
import { MachineTabs } from "./page-tabs.tsx";

type Open =
  | { kind: "screen"; computerId: string; agentId: string }
  | { kind: "configure"; computer: WorkspaceComputer }
  | { kind: "add" };

/** The workspace's computers, side by side. */
export function ComputersList({
  workspaceId,
  computers,
  agents,
  onOpen,
  onWrite,
  onAdd,
}: {
  workspaceId: string;
  computers: readonly WorkspaceComputer[];
  agents: ReadonlyMap<string, AgentSummary>;
  onOpen: (open: Open) => void;
  onWrite: (agentId: string) => void;
  onAdd: () => void;
}) {
  const { t } = useTranslation("computer");
  const main = computers.find((one) => one.state === "running")?.id;
  return (
    <>
      {computers.length === 0 ? (
        <p className="m-none">{t("computers.empty")}</p>
      ) : null}
      <ul className="m-pcs">
        {computers.map((computer) => (
          <li key={computer.id}>
            <ComputerCard
              workspaceId={workspaceId}
              computer={computer}
              agents={agents}
              main={computer.id === main}
              onWrite={onWrite}
              onScreen={(agentId) =>
                onOpen({ kind: "screen", computerId: computer.id, agentId })
              }
              onConfigure={() => onOpen({ kind: "configure", computer })}
            />
          </li>
        ))}
      </ul>
      <div className="m-box">
        <AddTile
          face={<ComputerFace />}
          title={t("dialog.new")}
          hint={t("computers.addHint")}
          onAdd={onAdd}
        />
      </div>
    </>
  );
}

/** The workspace's computers and who uses them most, in the frame of a tool or of the settings. */
function Computers({
  workspaceId,
  frame,
}: {
  workspaceId: string;
  frame: (add: ReactNode, content: ReactNode) => ReactNode;
}) {
  const { t } = useTranslation(["computer", "common"]);
  const list = useWorkspaceComputers(workspaceId);
  const all = useAgents().data?.agents ?? [];
  const agents = all.filter((agent) => agent.workspaceId === workspaceId);
  const [open, setOpen] = useState<Open>();
  const close = () => setOpen(undefined);
  const dm = useDmSender(workspaceId, close);
  const data = list.data;
  const error = list.error ? errorText(list.error) : dm.error;
  const add = data?.available ? (
    <Button
      variant="secondary"
      data-glow="computers"
      onClick={() => setOpen({ kind: "add" })}
    >
      {t("computer:computers.add")}
    </Button>
  ) : null;
  return frame(
    add,
    <>
      {error ? (
        <p role="alert" className="m-err">
          {error}
        </p>
      ) : null}
      {list.isPending ? <p className="m-none">{t("common:loading")}</p> : null}
      {data?.available === false ? (
        <p className="m-none">{t("computer:unavailable")}</p>
      ) : null}
      {data?.available ? (
        <>
          <ComputersList
            workspaceId={workspaceId}
            computers={data.computers}
            // A representative may work here without being of this workspace.
            agents={new Map(all.map((agent) => [agent.id, agent]))}
            onOpen={setOpen}
            onWrite={(agentId) => void dm.sendDm(agentId)}
            onAdd={() => setOpen({ kind: "add" })}
          />
          <ComputerUsageSection workspaceId={workspaceId} agents={agents} />
        </>
      ) : null}
      {open?.kind === "screen" ? (
        <ScreenPanel
          computerId={open.computerId}
          workspaceId={workspaceId}
          agentId={open.agentId}
          onClose={close}
        />
      ) : null}
      {open?.kind === "add" || open?.kind === "configure" ? (
        <ComputerDialog
          workspaceId={workspaceId}
          computer={open.kind === "configure" ? open.computer : undefined}
          number={
            open.kind === "configure"
              ? open.computer.number
              : (data?.computers.length ?? 0) + 1
          }
          agents={agents}
          onClose={close}
        />
      ) : null}
    </>,
  );
}

/** Among the settings, beside the machines they run on. */
export function ComputersPage({
  workspaceId,
  onBack,
}: {
  workspaceId: string;
  onBack: () => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <Computers
      workspaceId={workspaceId}
      frame={(add, content) => (
        <SettingsPane
          title={t("menu.machines.name")}
          onBack={onBack}
          tabs={<MachineTabs workspaceId={workspaceId} tab="computers" />}
          actions={add}
        >
          {content}
        </SettingsPane>
      )}
    />
  );
}

/** Among the tools of a space. */
export function ComputersTool({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("shell");
  return (
    <Computers
      workspaceId={workspaceId}
      frame={(add, content) => (
        <ToolPage
          workspaceId={workspaceId}
          title={t("tools.computers.name")}
          text={t("tools.computers.text")}
          action={add}
        >
          {content}
        </ToolPage>
      )}
    />
  );
}
