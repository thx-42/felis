import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { NewProjectDialog } from "./new-project-dialog.tsx";

/** The empty place where the next project goes, a line at the end of the projects. */
export function NewProjectCard({
  workspaceId,
  className,
}: {
  workspaceId: string;
  className?: string;
}) {
  const { t } = useTranslation("projects");
  const [creating, setCreating] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setCreating(true)}
        className={cn("m-row m-code-newpj", className)}
      >
        <span className="m-ic">
          <Icon name="plus" />
        </span>
        <span className="m-tx">
          <b>{t("new")}</b>
          <p>{t("newHint")}</p>
        </span>
      </button>
      {creating ? (
        <NewProjectDialog
          workspaceId={workspaceId}
          onClose={() => setCreating(false)}
        />
      ) : null}
    </>
  );
}
