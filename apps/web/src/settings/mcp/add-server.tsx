import type { RegistryDraft } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { GroupHead, SetCard } from "../kit.tsx";
import { CatalogTab } from "./catalog-tab.tsx";
import { CustomTab } from "./custom-tab.tsx";
import { ImportTab } from "./import-tab.tsx";

const tabs = ["catalog", "custom", "import"] as const;
type Tab = (typeof tabs)[number];

function AddPanel({
  workspaceId,
  tab,
  onTab,
  draft,
  onDraft,
  onAdded,
}: {
  workspaceId: string;
  tab: Tab;
  onTab: (tab: Tab) => void;
  draft: RegistryDraft | undefined;
  onDraft: (draft: RegistryDraft) => void;
  onAdded: () => void;
}) {
  const { t } = useTranslation("mcp");
  const id = (name: Tab) => `mcp-${workspaceId}-${name}`;
  return (
    <SetCard className="min-h-0 gap-4">
      <div className="relative flex flex-col gap-4">
        <div
          role="tablist"
          aria-label={t("add.title")}
          className="seg self-start"
        >
          {tabs.map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              id={`${id(name)}-tab`}
              aria-controls={id(name)}
              aria-selected={tab === name}
              onClick={() => onTab(name)}
              className={tab === name ? "on" : undefined}
            >
              {t(`add.tabs.${name}`)}
            </button>
          ))}
        </div>
        <div role="tabpanel" id={id(tab)} aria-labelledby={`${id(tab)}-tab`}>
          {tab === "catalog" ? (
            <CatalogTab workspaceId={workspaceId} onDraft={onDraft} />
          ) : tab === "custom" ? (
            <CustomTab
              key={draft?.name ?? "new"}
              workspaceId={workspaceId}
              draft={draft}
              onAdded={onAdded}
            />
          ) : (
            <ImportTab workspaceId={workspaceId} />
          )}
        </div>
      </div>
    </SetCard>
  );
}

/** The mockup's "Ajouter un serveur": catalog, custom or pasted JSON, the catalog first. */
export function AddServer({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("mcp");
  const [tab, setTab] = useState<Tab>("catalog");
  const [draft, setDraft] = useState<RegistryDraft>();
  return (
    <section className="flex flex-col gap-3">
      <GroupHead title={t("add.title")} />
      <AddPanel
        workspaceId={workspaceId}
        tab={tab}
        onTab={setTab}
        draft={draft}
        onDraft={(chosen) => {
          setDraft(chosen);
          setTab("custom");
        }}
        onAdded={() => setDraft(undefined)}
      />
    </section>
  );
}
