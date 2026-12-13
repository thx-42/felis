import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { NewProjectDialog } from "./new-project-dialog.tsx";

/** The empty place where the next project goes. */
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
        aria-label={t("new")}
        onClick={() => setCreating(true)}
        className={cn(
          "flex flex-col items-center justify-center gap-1 rounded-lg border-[1.5px] border-line-2 border-dashed p-4 text-center text-ink-2 hover:border-accent hover:text-ink",
          className,
        )}
      >
        <span aria-hidden="true" className="text-xl leading-none">
          +
        </span>
        <span className="text-sm font-semibold">{t("new")}</span>
        <span className="t3 text-xs">{t("newHint")}</span>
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
