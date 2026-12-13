import type { ListedArtifact } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { ArtifactTile } from "./artifact-tile.tsx";
import { CreateArtifact } from "./create-artifact.tsx";
import { useArtifacts } from "./queries.ts";

const filters = ["all", "apps", "designs"] as const;
type Filter = (typeof filters)[number];

type Found = { artifacts: ListedArtifact[]; workspaceId: string };

/** The latest ones on one line, at the foot of the page. */
function Recent({
  artifacts,
  workspaceId,
  onAll,
}: Found & { onAll: () => void }) {
  const { t } = useTranslation("artifacts");
  const sidebar = useSidebar(workspaceId).data;
  return (
    <>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="label">{t("list.recent")}</h2>
        <Button variant="ghost" size="sm" onClick={onAll}>
          {t("list.seeAll")}
        </Button>
      </div>
      <div className="-mx-1 flex gap-3 overflow-x-auto p-1 [scrollbar-width:none]">
        {artifacts.slice(0, 8).map((artifact) => (
          <div key={artifact.id} className="w-52 flex-none">
            <ArtifactTile artifact={artifact} sidebar={sidebar} small />
          </div>
        ))}
      </div>
    </>
  );
}

/** Every artifact one may read in the workspace, newest first (D-121). */
function Library({
  artifacts,
  workspaceId,
  onLess,
}: Found & { onLess: () => void }) {
  const { t } = useTranslation("artifacts");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const sidebar = useSidebar(workspaceId).data;
  const wanted = search.trim().toLocaleLowerCase();
  const shown = artifacts.filter(
    (artifact) =>
      (filter === "all" || (filter === "apps") === (artifact.kind === "app")) &&
      artifact.title.toLocaleLowerCase().includes(wanted),
  );
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="seg">
          {filters.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={filter === name}
              onClick={() => setFilter(name)}
              className={cn(filter === name && "on")}
            >
              {t(`list.${name}`)}
            </button>
          ))}
        </div>
        <Input
          type="search"
          aria-label={t("list.search")}
          placeholder={t("list.search")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="ml-auto h-[34px] w-64 max-md:order-last max-md:w-full"
        />
        <Button variant="ghost" size="sm" onClick={onLess}>
          {t("list.collapse")}
        </Button>
      </div>
      {shown.length === 0 ? (
        <p className="t3 text-sm">{t("list.noMatch")}</p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5">
          {shown.map((artifact) => (
            <ArtifactTile
              key={artifact.id}
              artifact={artifact}
              sidebar={sidebar}
            />
          ))}
        </div>
      )}
    </>
  );
}

/** Make an app or a design, and find again those already made. */
export function ArtifactsPage({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("artifacts");
  const [all, setAll] = useState(false);
  const list = useArtifacts(workspaceId);
  const artifacts = list.data?.artifacts ?? [];
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-bg">
      <h1 className="sr-only">{t("list.title")}</h1>
      {all ? null : <CreateArtifact workspaceId={workspaceId} />}
      {list.isError ? (
        <p role="alert" className="px-7 py-4 text-sm text-danger">
          {errorText(list.error)}
        </p>
      ) : null}
      {artifacts.length === 0 ? null : (
        <section
          aria-label={t("list.title")}
          className={cn(
            "flex-none px-7 max-md:px-4",
            all ? "py-5" : "border-t border-line pt-3 pb-4",
          )}
        >
          {all ? (
            <Library
              artifacts={artifacts}
              workspaceId={workspaceId}
              onLess={() => setAll(false)}
            />
          ) : (
            <Recent
              artifacts={artifacts}
              workspaceId={workspaceId}
              onAll={() => setAll(true)}
            />
          )}
        </section>
      )}
    </div>
  );
}
