import type { AgentSummary } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { inScope, type Scope, sameScope } from "./scope.ts";

type Choice = { scope: Scope; label: string };

const chipClass =
  "inline-flex h-8 flex-none items-center gap-1.5 rounded-full px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

/** Which agents the list shows: all, the personal ones, or one workspace's. */
export function ScopeTabs({
  scope,
  onChange,
  workspaces,
  agents,
}: {
  scope: Scope;
  onChange: (scope: Scope) => void;
  workspaces: readonly { id: string; name: string }[];
  agents: readonly AgentSummary[];
}) {
  const { t } = useTranslation("agents");
  const choices: Choice[] = [
    { scope: "all", label: t("scope.all") },
    { scope: "personal", label: t("scope.personal") },
    ...workspaces.map((workspace) => ({
      scope: { workspaceId: workspace.id },
      label: workspace.name,
    })),
  ];
  return (
    <div
      role="tablist"
      aria-label={t("scope.label")}
      className="flex gap-1.5 overflow-x-auto px-6 pt-4"
    >
      {choices.map((choice) => {
        const on = sameScope(choice.scope, scope);
        const count = agents.filter((agent) =>
          inScope(agent, choice.scope),
        ).length;
        return (
          <button
            type="button"
            role="tab"
            key={
              typeof choice.scope === "string"
                ? choice.scope
                : choice.scope.workspaceId
            }
            aria-selected={on}
            onClick={() => onChange(choice.scope)}
            className={cn(
              chipClass,
              on
                ? "bg-hover text-ink"
                : "text-ink-3 hover:bg-raised hover:text-ink-2",
            )}
          >
            <span className="max-w-40 truncate">{choice.label}</span>
            <span className="text-xs text-ink-3">{count}</span>
          </button>
        );
      })}
    </div>
  );
}
