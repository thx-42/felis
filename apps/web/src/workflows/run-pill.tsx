import type { WorkflowRunView } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";

function toneOf(status: WorkflowRunView["status"]): string | undefined {
  switch (status) {
    case "done":
      return "m-g";
    case "failed":
      return "wf-bad";
    case "running":
      return "m-a";
    case "waiting":
    case "interrupted":
      return "m-q";
    case "silent":
      return undefined;
  }
}

/** The outcome of a run, as a short coloured pill. */
export function RunPill({
  status,
  className,
  children,
}: {
  status: WorkflowRunView["status"];
  className?: string | undefined;
  children?: ReactNode;
}) {
  const { t } = useTranslation("workflows");
  return (
    <span className={cn("m-pc2", toneOf(status), className)}>
      {children ?? t(`runStatus.${status}`)}
    </span>
  );
}
