import type { ListedArtifact, MakingThread } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { IconButton } from "../kit/bits.tsx";
import { SearchField } from "../kit/controls.tsx";
import { Icon } from "../kit/icon.tsx";
import { PageHead } from "../kit/page.tsx";
import { RowButton } from "../kit/row.tsx";
import { errorText } from "../settings/errors.ts";
import { SpacePage } from "../shell/space-page.tsx";
import { ToolsBack } from "../shell/tool-page.tsx";
import { TemplatesSheet } from "./artifact-templates.tsx";
import { ArtifactTile, MakingTile } from "./artifact-tile.tsx";
import { CreateArtifact } from "./create-artifact.tsx";
import {
  type GalleryFilter,
  galleryFilters,
  matchesFilter,
} from "./gallery-filter.ts";
import { GalleryVersions } from "./gallery-versions.tsx";
import { useArtifacts } from "./queries.ts";

/** Asked for, without an artifact yet. */
const startedIn = ({
  artifacts,
  making,
}: {
  artifacts: ListedArtifact[];
  making: MakingThread[];
}) =>
  making.filter(
    (entry) =>
      !artifacts.some((made) =>
        [made.threadId, made.chatThreadId].includes(entry.threadId),
      ),
  );

const madeIn = (making: readonly MakingThread[], artifact: ListedArtifact) =>
  making.some((entry) => entry.threadId === artifact.chatThreadId);

function Gallery({
  artifacts,
  making,
  workspaceId,
  filter,
  search,
}: {
  artifacts: ListedArtifact[];
  making: MakingThread[];
  workspaceId: string;
  filter: GalleryFilter;
  search: string;
}) {
  const { t } = useTranslation("artifacts");
  const sidebar = useSidebar(workspaceId).data;
  const wanted = search.trim().toLocaleLowerCase();
  const shown = artifacts.filter(
    (artifact) =>
      matchesFilter(filter, artifact) &&
      artifact.title.toLocaleLowerCase().includes(wanted),
  );
  // Its kind is not known yet: only found among all of them.
  const started =
    filter === "all"
      ? startedIn({ artifacts, making }).filter((entry) =>
          entry.title.toLocaleLowerCase().includes(wanted),
        )
      : [];
  if (shown.length + started.length === 0) {
    return (
      <p className="m-hint2" style={{ padding: "20px 0", textAlign: "left" }}>
        {filter === "documents"
          ? t("list.noDocuments")
          : wanted === "" && artifacts.length + making.length === 0
            ? t("list.empty")
            : t("list.noMatch")}
      </p>
    );
  }
  return (
    <div className="m-gridf">
      {started.map((entry) => (
        <MakingTile
          key={entry.threadId}
          making={entry}
          workspaceId={workspaceId}
        />
      ))}
      {shown.map((artifact) => (
        <ArtifactTile
          key={artifact.id}
          artifact={artifact}
          sidebar={sidebar}
          making={madeIn(making, artifact)}
        />
      ))}
    </div>
  );
}

function GalleryPrompt({
  filter,
  onFilter,
  search,
  searching,
  onSearching,
  onSearch,
  onCreate,
  onTemplates,
}: {
  filter: GalleryFilter;
  onFilter: (filter: GalleryFilter) => void;
  search: string;
  searching: boolean;
  onSearching: (searching: boolean) => void;
  onSearch: (search: string) => void;
  onCreate: () => void;
  onTemplates: () => void;
}) {
  const { t } = useTranslation("artifacts");
  return (
    <>
      <PageHead
        title={t("list.title")}
        text={t("list.subtitle")}
        action={
          <IconButton
            name={searching ? "x" : "search"}
            label={searching ? t("list.closeSearch") : t("list.search")}
            on={searching}
            onClick={() => {
              onSearching(!searching);
              if (searching) onSearch("");
            }}
          />
        }
      />
      {searching ? (
        <div className="m-mksearch">
          <SearchField
            placeholder={t("list.search")}
            value={search}
            autoFocus
            onChange={onSearch}
          />
        </div>
      ) : null}
      <button
        type="button"
        className="m-search"
        style={{ width: "100%", marginBottom: 12 }}
        onClick={onCreate}
      >
        <Icon name="pen" />
        {t("create.heading")}
      </button>
      <div className="m-chips" style={{ paddingTop: 0 }}>
        {galleryFilters.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={filter === name}
            onClick={() => onFilter(name)}
            className={filter === name ? "m-on" : undefined}
          >
            {t(`list.${name}`)}
          </button>
        ))}
        <button type="button" onClick={onTemplates}>
          {t("list.templates")}
        </button>
      </div>
    </>
  );
}

/** Creations: apps and designs, the filters in chips, and the way to ask for one. */
export function ArtifactsPage({ workspaceId }: { workspaceId: string }) {
  const [filter, setFilter] = useState<GalleryFilter>("all");
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [create, setCreate] = useState<{ key: number; text: string }>();
  const [templates, setTemplates] = useState(false);
  const [versions, setVersions] = useState(false);
  const { t } = useTranslation("artifacts");
  const list = useArtifacts(workspaceId);
  const { artifacts, making } = list.data ?? { artifacts: [], making: [] };
  const openCreate = (text = "") =>
    setCreate((before) => ({ key: (before?.key ?? 0) + 1, text }));
  return (
    <SpacePage workspaceId={workspaceId}>
      <ToolsBack workspaceId={workspaceId} />
      <GalleryPrompt
        filter={filter}
        onFilter={setFilter}
        search={search}
        searching={searching}
        onSearching={setSearching}
        onSearch={setSearch}
        onCreate={() => openCreate()}
        onTemplates={() => setTemplates(true)}
      />
      {list.isError ? (
        <p role="alert" className="m-err-text" style={{ padding: "10px 0" }}>
          {errorText(list.error)}
        </p>
      ) : null}
      <Gallery
        artifacts={artifacts}
        making={making}
        workspaceId={workspaceId}
        filter={filter}
        search={search}
      />
      <div className="m-box m-mkvers">
        <RowButton
          lead={
            <span className="m-ic">
              <Icon name="back" />
            </span>
          }
          title={t("list.versions")}
          text={t("list.versionsHint")}
          onClick={() => setVersions(true)}
        />
      </div>
      {versions ? (
        <GalleryVersions
          workspaceId={workspaceId}
          artifacts={artifacts}
          making={making}
          onClose={() => setVersions(false)}
        />
      ) : null}
      {templates ? (
        <TemplatesSheet
          workspaceId={workspaceId}
          onClose={() => setTemplates(false)}
          onIdea={(text) => {
            setTemplates(false);
            openCreate(text);
          }}
        />
      ) : null}
      {create ? (
        <CreateArtifact
          key={create.key}
          workspaceId={workspaceId}
          initialText={create.text}
          onClose={() => setCreate(undefined)}
        />
      ) : null}
    </SpacePage>
  );
}
