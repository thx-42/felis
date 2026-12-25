import type { ToolCallStatus } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";

const signs = {
  pending: "hand",
  done: "ok",
  error: "x",
  denied: "x",
} as const;

/** A spinner while the call runs, then how it ended. */
export function ToolStatus({ status }: { status: ToolCallStatus }) {
  const { t } = useTranslation("chat");
  const label = t(`tool.status.${status}.label`);
  return (
    <span role="img" aria-label={label} className={cn("m-dst", `m-${status}`)}>
      {status === "running" ? <i /> : <Icon name={signs[status]} />}
    </span>
  );
}
