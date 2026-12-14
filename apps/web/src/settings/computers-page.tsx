import type { AgentSummary, WorkspaceComputer } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { useWorkspaceComputers } from "../computer/queries.ts";
import { ScreenPanel } from "../computer/screen-panel.tsx";
import { useMe } from "../onboarding/queries.ts";
import { Button } from "../ui/button.tsx";
import { PlusIcon } from "../ui/plus-icon.tsx";
import { ComputerCard } from "./computer-card.tsx";
import { ComputerDialog } from "./computer-dialog.tsx";
import { ComputerUsageSection } from "./computer-usage.tsx";
import { errorText } from "./errors.ts";

type Open =
  | { kind: "screen"; computerId: string; agentId: string }
  | { kind: "configure"; computer: WorkspaceComputer }
  | { kind: "add" };

/** The workspace's computers, side by side. */
export function ComputersList({
  computers,
  agents,
  onOpen,
}: {
  computers: readonly WorkspaceComputer[];
  agents: ReadonlyMap<string, AgentSummary>;
  onOpen: (open: Open) => void;
}) {
  const { t } = useTranslation("computer");
  if (computers.length === 0) {
    return <p className="t3 text-sm">{t("computers.empty")}</p>;
  }
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {computers.map((computer) => (
        <ComputerCard
          key={computer.id}
          computer={computer}
          agents={agents}
          onScreen={(agentId) =>
            onOpen({ kind: "screen", computerId: computer.id, agentId })
          }
          onConfigure={() => onOpen({ kind: "configure", computer })}
        />
      ))}
    </ul>
  );
}

function WorkspaceComputers({
  workspaceId,
  name,
  titled,
}: {
  workspaceId: string;
  name: string;
  titled: boolean;
}) {
  const { t } = useTranslation(["computer", "common"]);
  const list = useWorkspaceComputers(workspaceId);
  const all = useAgents().data?.agents ?? [];
  const agents = all.filter((agent) => agent.workspaceId === workspaceId);
  const [open, setOpen] = useState<Open>();
  const data = list.data;
  const close = () => setOpen(undefined);
  return (
    <div className="flex flex-col gap-[22px]">
      <div className="flex min-h-9 flex-wrap items-center gap-3">
        <h2 className="h1 mr-auto">
          {titled
            ? t("computer:computers.titleNamed", { name })
            : t("computer:computers.title")}
        </h2>
        {data?.available ? (
          <Button size="sm" onClick={() => setOpen({ kind: "add" })}>
            <PlusIcon />
            {t("computer:computers.add")}
          </Button>
        ) : null}
      </div>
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
    </div>
  );
}

/** ⚙ › Computers: the workspace's computers, and who uses them most. */
export function ComputersPage() {
  const me = useMe();
  const workspaces = me.data?.workspaces ?? [];
  return (
    <div className="flex flex-col gap-12">
      {me.isError ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(me.error)}
        </p>
      ) : null}
      {workspaces.map((workspace) => (
        <WorkspaceComputers
          key={workspace.id}
          workspaceId={workspace.id}
          name={workspace.name}
          titled={workspaces.length > 1}
        />
      ))}
    </div>
  );
}
