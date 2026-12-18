import {
  type AddOfficial,
  type Official,
  officialCategories,
  type RegistryDraft,
} from "@felis/shared";
import { useDeferredValue, useState } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "../../ui/input.tsx";
import { errorText } from "../errors.ts";
import { GroupHead } from "../kit.tsx";
import { CatalogGuide } from "./catalog-guide.tsx";
import { OfficialCard, OfficialForm } from "./catalog-official.tsx";
import { useAddOfficial, useOfficials } from "./catalog-queries.ts";
import { RegistrySection } from "./catalog-registry.tsx";
import { useAllAgents, useConnectServer } from "./queries.ts";

export type CatalogTabProps = {
  workspaceId: string;
  /** A registry server was chosen: the custom form opens, prefilled. */
  onDraft: (draft: RegistryDraft) => void;
};

/** The steps on the service's side, then what to paste, for one entry. */
function PickingPane({
  picking,
  busy,
  error,
  onCancel,
  onSubmit,
}: {
  picking: Official;
  busy: boolean;
  error: unknown;
  onCancel: () => void;
  onSubmit: (input: AddOfficial) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <CatalogGuide official={picking.id} />
      <OfficialForm
        key={picking.id}
        official={picking}
        busy={busy}
        error={error}
        onCancel={onCancel}
        onSubmit={onSubmit}
      />
    </div>
  );
}

/** Loading, error, and the entries grouped by category. */
function OfficialGrid({
  shown,
  pending,
  error,
  onAdd,
}: {
  shown: Official[];
  pending: boolean;
  error: unknown;
  onAdd: (official: Official) => void;
}) {
  const { t } = useTranslation("mcp");
  return (
    <>
      {pending ? (
        <p className="text-sm text-ink-3">{t("catalog.loading")}</p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(error)}
        </p>
      ) : null}
      {officialCategories.map((category) => {
        const entries = shown.filter((entry) => entry.category === category);
        if (entries.length === 0) return null;
        return (
          <section key={category} className="flex flex-col">
            <GroupHead title={t(`catalog.categories.${category}`)} />
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {entries.map((official) => (
                <OfficialCard
                  key={official.id}
                  official={official}
                  onAdd={onAdd}
                />
              ))}
            </div>
          </section>
        );
      })}
      {!pending && !error && shown.length === 0 ? (
        <p className="text-sm text-ink-3">{t("catalog.empty")}</p>
      ) : null}
    </>
  );
}

/**
 * Adding an entry: for every agent, its tools read at once. A single server
 * that signs in sends the human straight to the service.
 */
function useAddEntry(workspaceId: string, onAdded: () => void) {
  const add = useAddOfficial(workspaceId);
  const connect = useConnectServer(workspaceId);
  const agents = useAllAgents(workspaceId);
  const submit = (official: Official, input: AddOfficial) =>
    add.mutate(
      { id: official.id, input: { ...input, agents } },
      {
        onSuccess: ({ servers }) => {
          onAdded();
          const [first, ...rest] = servers;
          const config = first?.config;
          if (first && rest.length === 0 && config?.kind === "remote") {
            if (config.oauth) connect.mutate(first.name);
          }
        },
      },
    );
  return { add, submit, error: add.error ?? connect.error };
}

/** "Catalog": our entries first, then the public MCP registry. */
export function CatalogTab({ workspaceId, onDraft }: CatalogTabProps) {
  const { t } = useTranslation("mcp");
  const [search, setSearch] = useState("");
  const [picking, setPicking] = useState<Official>();
  const deferred = useDeferredValue(search);
  const officials = useOfficials(workspaceId);
  const { add, submit, error } = useAddEntry(workspaceId, () =>
    setPicking(undefined),
  );
  const needle = search.trim().toLowerCase();
  const shown = (officials.data ?? []).filter(
    (official) =>
      needle === "" ||
      official.title.toLowerCase().includes(needle) ||
      official.id.includes(needle),
  );
  const choose = (official: Official) => {
    add.reset();
    if (official.needs === "none" || official.needs === "oauth") {
      submit(official, {});
    } else {
      setPicking(official);
    }
  };
  return (
    <div className="flex flex-col gap-6">
      <Input
        type="search"
        aria-label={t("catalog.searchLabel")}
        placeholder={t("catalog.search")}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {picking ? (
        <PickingPane
          picking={picking}
          busy={add.isPending}
          error={error}
          onCancel={() => {
            add.reset();
            setPicking(undefined);
          }}
          onSubmit={(input) => submit(picking, input)}
        />
      ) : error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(error)}
        </p>
      ) : null}
      <OfficialGrid
        shown={shown}
        pending={officials.isPending}
        error={officials.error}
        onAdd={choose}
      />
      <RegistrySection
        workspaceId={workspaceId}
        query={deferred.trim()}
        onDraft={onDraft}
      />
    </div>
  );
}
