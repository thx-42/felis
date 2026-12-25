import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { IconButton } from "../kit/bits.tsx";
import { useDeleteWorkflow } from "./queries.ts";

/** Deletes an automation for good, once it was said what goes with it. */
export function DeleteWorkflow({
  workspaceId,
  id,
  name,
}: {
  workspaceId: string;
  id: string;
  name: string;
}) {
  const { t } = useTranslation("workflows");
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const remove = useDeleteWorkflow(workspaceId, id);
  // Its unsaved changes go with it: nothing left to ask about them.
  const leave = () =>
    void navigate({
      to: "/w/$workspaceId/workflows",
      params: { workspaceId },
      ignoreBlocker: true,
    });
  return (
    <>
      <IconButton
        name="trash"
        label={t("delete.open", { name })}
        onClick={() => setAsking(true)}
      />
      {asking ? (
        <FormDialog
          danger
          title={t("delete.title", { name })}
          submitLabel={t("delete.confirm")}
          state={remove}
          onSubmit={() => remove.mutate(undefined, { onSuccess: leave })}
          onClose={() => setAsking(false)}
        >
          <p className="text-ink-2">{t("delete.text")}</p>
        </FormDialog>
      ) : null}
    </>
  );
}
