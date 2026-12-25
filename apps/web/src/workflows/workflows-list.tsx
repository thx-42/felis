import type { WorkflowSummary } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, IconTile } from "../kit/bits.tsx";
import { RowButton } from "../kit/row.tsx";
import { errorText } from "../settings/errors.ts";
import { ToolPage } from "../shell/tool-page.tsx";
import { NewWorkflowDialog, NoWorkflow } from "./new-workflow.tsx";
import { PassagesSheet } from "./passages-sheet.tsx";
import { useWorkflows } from "./queries.ts";
import { WorkflowPan } from "./workflow-pan.tsx";

function openEditor(
  navigate: ReturnType<typeof useNavigate>,
  workspaceId: string,
  id: string,
) {
  void navigate({
    to: "/w/$workspaceId/workflows",
    params: { workspaceId },
    search: { id },
  });
}

function ListItems({
  workspaceId,
  summaries,
  isOpen,
  onToggle,
  onAddStep,
  onPassages,
}: {
  workspaceId: string;
  summaries: readonly WorkflowSummary[];
  isOpen: (id: string, index: number) => boolean;
  onToggle: (id: string, index: number) => void;
  onAddStep: () => void;
  onPassages: () => void;
}) {
  const { t } = useTranslation("workflows");
  return (
    <>
      {summaries.map((workflow, index) => (
        <WorkflowPan
          key={workflow.id}
          workspaceId={workspaceId}
          workflow={workflow}
          expanded={isOpen(workflow.id, index)}
          onToggle={() => onToggle(workflow.id, index)}
        />
      ))}
      <Box className="wf-addbox">
        <RowButton
          lead={<IconTile name="plus" />}
          title={t("list.addStep")}
          text={t("list.addStepHint")}
          onClick={onAddStep}
        />
        <RowButton
          lead={<IconTile name="list" />}
          title={t("list.passages")}
          text={t("list.passagesHint")}
          onClick={onPassages}
        />
      </Box>
    </>
  );
}

/** The automations of a space: each can be switched on, opened and read as steps. */
export function WorkflowsList({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["workflows", "shell", "common"]);
  const navigate = useNavigate();
  const list = useWorkflows(workspaceId);
  const summaries = list.data?.workflows ?? [];
  const [making, setMaking] = useState(false);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [passages, setPassages] = useState(false);
  const isOpen = (id: string, index: number) => opened[id] ?? index === 0;
  const target =
    summaries.find((workflow, index) => isOpen(workflow.id, index))?.id ??
    summaries[0]?.id;
  const addStep = () => {
    if (target === undefined) setMaking(true);
    else openEditor(navigate, workspaceId, target);
  };
  return (
    <>
      <ToolPage
        workspaceId={workspaceId}
        title={t("shell:tools.workflows.name")}
        text={t("shell:tools.workflows.text")}
        action={
          <button
            type="button"
            className="m-bt"
            onClick={() => setMaking(true)}
          >
            {t("create.open")}
          </button>
        }
      >
        {list.isPending ? (
          <p className="m-emp">{t("common:loading")}</p>
        ) : list.isError ? (
          <p role="alert" className="m-emp wf-error">
            {errorText(list.error)}
          </p>
        ) : summaries.length === 0 ? (
          <NoWorkflow onNew={() => setMaking(true)} />
        ) : (
          <ListItems
            workspaceId={workspaceId}
            summaries={summaries}
            isOpen={isOpen}
            onToggle={(id, index) =>
              setOpened((now) => ({
                ...now,
                [id]: !isOpen(id, index),
              }))
            }
            onAddStep={addStep}
            onPassages={() => setPassages(true)}
          />
        )}
      </ToolPage>
      {making ? (
        <NewWorkflowDialog
          workspaceId={workspaceId}
          onClose={() => setMaking(false)}
        />
      ) : null}
      {passages && target !== undefined ? (
        <PassagesSheet
          workspaceId={workspaceId}
          workflowId={target}
          onClose={() => setPassages(false)}
        />
      ) : null}
    </>
  );
}
