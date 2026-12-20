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
import { AddTile, cardGrid } from "./kit.tsx";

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
    <div className="flex flex-col gap-3">
      {computers.length === 0 ? (
        <p className="t3 text-sm">{t("computers.empty")}</p>
      ) : null}
      <ul className={cardGrid}>
        {computers.map((computer) => (
          <li key={computer.id} className="grid">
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
        <li className="grid">
          <AddTile
            face={<ComputerFace />}
            title={t("dialog.new")}
            hint={t("computers.addHint")}
            onAdd={onAdd}
          />
        </li>
      </ul>
    </div>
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
  const { t } = useTranslation(["computer", "common"]);
  const list = useWorkspaceComputers(workspaceId);
  const all = useAgents().data?.agents ?? [];
  const agents = all.filter((agent) => agent.workspaceId === workspaceId);
  const [open, setOpen] = useState<Open>();
  const data = list.data;
  const close = () => setOpen(undefined);
  return (
    <SettingsPane
      title={t("computer:computers.title")}
      onBack={onBack}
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
        <p role="alert" className="text-sm text-danger">
          {errorText(list.error)}
        </p>
      ) : null}
      {list.isPending ? (
        <p className="t3 text-sm">{t("common:loading")}</p>
      ) : null}
      {data?.available === false ? (
        <p className="t3 text-sm">{t("computer:unavailable")}</p>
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
