import type { AgentSummary, WorkspaceComputer } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { useWorkspaceComputers } from "../computer/queries.ts";
import { ScreenPanel } from "../computer/screen-panel.tsx";
import { SettingsPane } from "../manage/frame.tsx";
import { Button } from "../ui/button.tsx";
import { PlusIcon } from "../ui/plus-icon.tsx";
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
  computers,
  agents,
  onOpen,
  onAdd,
}: {
  computers: readonly WorkspaceComputer[];
  agents: ReadonlyMap<string, AgentSummary>;
  onOpen: (open: Open) => void;
  onAdd: () => void;
}) {
  const { t } = useTranslation("computer");
  return (
    <>
      {computers.length === 0 ? (
        <p className="m-none">{t("computers.empty")}</p>
      ) : null}
      <ul className="m-pcs">
        {computers.map((computer) => (
          <li key={computer.id}>
            <ComputerCard
              computer={computer}
              agents={agents}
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

/** The workspace's computers, and who uses them most. */
export function ComputersPage({
  workspaceId,
  onBack,
}: {
  workspaceId: string;
  onBack: () => void;
}) {
  const { t } = useTranslation(["computer", "settings", "common"]);
  const list = useWorkspaceComputers(workspaceId);
  const all = useAgents().data?.agents ?? [];
  const agents = all.filter((agent) => agent.workspaceId === workspaceId);
  const [open, setOpen] = useState<Open>();
  const data = list.data;
  const close = () => setOpen(undefined);
  return (
    <SettingsPane
      title={t("settings:menu.machines.name")}
      onBack={onBack}
      tabs={<MachineTabs workspaceId={workspaceId} tab="computers" />}
      actions={
        data?.available ? (
          <Button
            size="sm"
            data-glow="computers"
            onClick={() => setOpen({ kind: "add" })}
          >
            <PlusIcon />
            {t("computer:computers.add")}
          </Button>
        ) : null
      }
    >
      {list.error ? (
        <p role="alert" className="m-err">
          {errorText(list.error)}
        </p>
      ) : null}
      {list.isPending ? <p className="m-none">{t("common:loading")}</p> : null}
      {data?.available === false ? (
        <p className="m-none">{t("computer:unavailable")}</p>
      ) : null}
      {data?.available ? (
        <>
          <ComputersList
            computers={data.computers}
            agents={new Map(agents.map((agent) => [agent.id, agent]))}
            onOpen={setOpen}
            onAdd={() => setOpen({ kind: "add" })}
          />
          <ComputerUsageSection workspaceId={workspaceId} agents={agents} />
        </>
      ) : null}
      {open?.kind === "screen" ? (
        <ScreenPanel
          computerId={open.computerId}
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
    </SettingsPane>
  );
}
