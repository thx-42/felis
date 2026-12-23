import { workflowDetailSchema } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog, NameField } from "../app-views/form-dialog.tsx";
import { api } from "../lib/api.ts";
import { newNode } from "./node-defaults.ts";

/** A new workflow starts switched off, with a trigger launched by hand. */
export function blankWorkflow(name: string) {
  const trigger = newNode("manual", {
    id: "manual",
    position: { x: 0, y: 0 },
    agent: "",
    human: "",
  });
  return {
    name: name.trim(),
    description: "",
    active: false,
    graph: {
      nodes: [trigger],
      edges: [],
      comments: [],
      groups: [],
      drawings: [],
    },
  };
}

function useCreateWorkflow(workspaceId: string, onCreated: () => void) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (name: string) =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/workflows`,
        workflowDetailSchema,
        { body: blankWorkflow(name) },
      ),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({
        queryKey: ["workflows", workspaceId],
      });
      onCreated();
      await navigate({
        to: "/w/$workspaceId/workflows",
        params: { workspaceId },
        search: { id: created.id },
      });
    },
  });
}

export function NewWorkflowDialog({
  workspaceId,
  onClose,
}: {
  workspaceId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("workflows");
  const [name, setName] = useState("");
  const create = useCreateWorkflow(workspaceId, onClose);
  return (
    <FormDialog
      title={t("create.title")}
      submitLabel={t("create.submit")}
      canSubmit={name.trim() !== ""}
      state={create}
      onSubmit={() => create.mutate(name)}
      onClose={onClose}
    >
      <NameField
        label={t("create.name")}
        value={name}
        onChange={setName}
        maxLength={80}
      />
    </FormDialog>
  );
}

export function NoWorkflow({ onNew }: { onNew: () => void }) {
  const { t } = useTranslation("workflows");
  return (
    <div className="wf-empty">
      <p className="m-emp">{t("page.empty")}</p>
      <button type="button" className="m-bt" onClick={onNew}>
        {t("create.open")}
      </button>
    </div>
  );
}
