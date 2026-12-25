import {
  type MemoryType,
  type MemoryView,
  memoryTypes,
  type SidebarMember,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AddButton } from "../kit/add-button.tsx";
import { Box } from "../kit/bits.tsx";
import { Chips, SearchField } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import { errorText } from "../settings/errors.ts";
import { MemoryEntry } from "./memory-entry.tsx";
import { MemoryForm } from "./memory-form.tsx";
import { memoryTarget, useMemories, useSaveMemory } from "./queries.ts";

type Filter = MemoryType | "all";

/** The memories kept by a filter and a search, one kind after the other. */
function sorted(
  rows: readonly MemoryView[],
  filter: Filter,
  query: string,
): MemoryView[] {
  const wanted = query.trim().toLocaleLowerCase();
  return memoryTypes
    .filter((type) => filter === "all" || type === filter)
    .flatMap((type) => rows.filter((row) => row.type === type))
    .filter((row) => row.text.toLocaleLowerCase().includes(wanted));
}

/** How much of what is always in an agent's sight is taken. */
function RoomLeft({ used, budget }: { used: number; budget: number }) {
  const { t } = useTranslation("rooms");
  const share = Math.min(100, Math.round((used / Math.max(1, budget)) * 100));
  return (
    <Box>
      <Row
        title={t("memory.room")}
        text={t("memory.roomHint", { used, budget })}
        aside={
          <span
            className="m-prog mt-0! w-24"
            role="progressbar"
            aria-label={t("memory.room")}
            aria-valuenow={used}
            aria-valuemin={0}
            aria-valuemax={budget}
          >
            <i style={{ width: `${share}%` }} />
          </span>
        }
      />
    </Box>
  );
}

function Failure({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="text-danger">
      {errorText(error)}
    </p>
  ) : null;
}

/** One scope: its memories, each opening on where it comes from, and its room. */
export function MemoryList({
  workspaceId,
  owner,
  members,
  agentId,
}: {
  workspaceId: string;
  owner: string | null;
  members: readonly SidebarMember[];
  /** A personal agent: its portable memory, workspaceId being its home. */
  agentId?: string | undefined;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const target = memoryTarget(agentId, workspaceId, owner);
  const memories = useMemories(target);
  const save = useSaveMemory(target);
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const data = memories.data;
  const rows = sorted(data?.memories ?? [], filter, query);
  return (
    <>
      <div className="m-flx">
        <div className="m-gr">
          <SearchField
            placeholder={t("memory.search")}
            value={query}
            onChange={setQuery}
          />
        </div>
        <AddButton label={t("memory.add")} onClick={() => setAdding(true)} />
      </div>
      <Chips
        label={t("memory.type")}
        value={filter}
        options={(["all", ...memoryTypes] as const).map((id) => ({
          id,
          label: t(id === "all" ? "memory.allTypes" : `memory.types.${id}`),
        }))}
        onChange={setFilter}
      />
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
      <Failure error={memories.error} />
      <Failure error={save.error} />
      {rows.length ? (
        <Box>
          {rows.map((entry) => (
            <MemoryEntry
              key={entry.id}
              workspaceId={workspaceId}
              agentId={agentId}
              entry={entry}
              members={members}
            />
          ))}
        </Box>
      ) : memories.error ? null : (
        <p className="m-emp">{t(data ? "memory.empty" : "common:loading")}</p>
      )}
      {data ? (
        <RoomLeft used={data.usedTokens} budget={data.budgetTokens} />
      ) : null}
    </>
  );
}
