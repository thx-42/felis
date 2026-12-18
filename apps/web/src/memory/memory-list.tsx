import {
  type MemoryType,
  memoryTypes,
  type SidebarMember,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { MemoryEntry } from "./memory-entry.tsx";
import { MemoryForm } from "./memory-form.tsx";
import { memoryTarget, useMemories, useSaveMemory } from "./queries.ts";

function TypeFilter({
  filter,
  onChange,
}: {
  filter: MemoryType | "";
  onChange: (filter: MemoryType | "") => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <fieldset aria-label={t("memory.type")} className="seg mb-2 self-start">
      <button
        type="button"
        className={cn(filter === "" && "on")}
        aria-pressed={filter === ""}
        onClick={() => onChange("")}
      >
        {t("memory.allTypes")}
      </button>
      {memoryTypes.map((type) => (
        <button
          key={type}
          type="button"
          className={cn(filter === type && "on")}
          aria-pressed={filter === type}
          onClick={() => onChange(type)}
        >
          {t(`memory.types.${type}`)}
        </button>
      ))}
    </fieldset>
  );
}

/** One scope: its budget, its filter and its memories grouped by type. */
export function MemoryList({
  workspaceId,
  owner,
  title,
  members,
  agentId,
}: {
  workspaceId: string;
  owner: string | null;
  title: string;
  members: readonly SidebarMember[];
  /** A personal agent: its portable memory, workspaceId being its home. */
  agentId?: string | undefined;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const target = memoryTarget(agentId, workspaceId, owner);
  const memories = useMemories(target);
  const save = useSaveMemory(target);
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<MemoryType | "">("");
  const data = memories.data;
  const rows = data?.memories ?? [];
  const groups = memoryTypes
    .filter((type) => filter === "" || type === filter)
    .map((type) => ({ type, entries: rows.filter((row) => row.type === type) }))
    .filter((group) => group.entries.length > 0);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto px-9 pt-7 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="h2 text-xl">{title}</h2>
        <Button onClick={() => setAdding(true)}>{t("memory.add")}</Button>
      </div>
      {data ? (
        <div className="my-3 flex items-center gap-4">
          <span
            className="bar h-1 flex-1"
            role="progressbar"
            aria-valuenow={data.usedTokens}
            aria-valuemin={0}
            aria-valuemax={data.budgetTokens}
          >
            <i
              style={{
                width: `${Math.min(100, (data.usedTokens / Math.max(1, data.budgetTokens)) * 100)}%`,
              }}
            />
          </span>
          <span className="t2 num whitespace-nowrap text-[13px]">
            {t("memory.budget", {
              used: data.usedTokens,
              budget: data.budgetTokens,
            })}
          </span>
        </div>
      ) : null}
      <TypeFilter filter={filter} onChange={setFilter} />
      {adding ? (
        <MemoryForm
          ownerMemberId={agentId === undefined ? owner : null}
          saving={save.isPending}
          onCancel={() => setAdding(false)}
          onSave={(input) =>
            save.mutate({ data: input }, { onSuccess: () => setAdding(false) })
          }
        />
      ) : null}
      {memories.error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(memories.error)}
        </p>
      ) : null}
      {save.error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(save.error)}
        </p>
      ) : null}
      {data && groups.length === 0 ? (
        <p className="t3 text-sm">{t("memory.empty")}</p>
      ) : null}
      <div className="flex flex-col gap-0.5">
        {groups.flatMap((group) =>
          group.entries.map((entry) => (
            <MemoryEntry
              key={entry.id}
              workspaceId={workspaceId}
              agentId={agentId}
              entry={entry}
              members={members}
            />
          )),
        )}
      </div>
    </div>
  );
}
