import type { DevtoolsEntry } from "@felis/shared";
import { cn } from "../lib/cn.ts";
import { entryColor } from "./trace-model.ts";

export function EntryBadge({
  entry,
  className,
}: {
  entry: DevtoolsEntry;
  className?: string;
}) {
  const color = entryColor(entry);
  return (
    <span
      className={cn(
        "inline-flex w-[68px] flex-none justify-center rounded-[4px] border px-1 py-1 font-mono text-[10px] font-medium uppercase leading-none tracking-wider",
        className,
      )}
      style={{
        color,
        borderColor: `color-mix(in srgb, ${color} 38%, transparent)`,
        backgroundColor: `color-mix(in srgb, ${color} 9%, transparent)`,
      }}
    >
      {entry.type}
    </span>
  );
}

export function ProblemDot({
  severity,
  className,
}: {
  severity?: "warn" | "error" | undefined;
  className?: string;
}) {
  if (severity === undefined) return null;
  return (
    <i
      aria-hidden="true"
      className={cn(
        "inline-block size-[7px] flex-none rounded-full",
        severity === "error" ? "bg-danger" : "bg-warn",
        className,
      )}
    />
  );
}
