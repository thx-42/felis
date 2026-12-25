import type { ListedArtifact, MakingThread } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { IconButton } from "../kit/bits.tsx";
import { Chips, SearchField } from "../kit/controls.tsx";
import { errorText } from "../settings/errors.ts";
import { SpacePage } from "../shell/space-page.tsx";
import { ToolsBack } from "../shell/tool-page.tsx";
import { ArtifactTile, MakingTile } from "./artifact-tile.tsx";
import { CreateHere } from "./create-artifact.tsx";
import {
  type GalleryFilter,
  galleryFilters,
  matchesFilter,
} from "./gallery-filter.ts";
import { GalleryLayers } from "./gallery-layers.tsx";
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

type Found = {
  artifacts: ListedArtifact[];
  making: MakingThread[];
  workspaceId: string;
};

function Tiles({
  artifacts,
  started,
  making,
  workspaceId,
}: Found & { started: MakingThread[] }) {
  const sidebar = useSidebar(workspaceId).data;
  return (
    <>
      {started.map((entry) => (
        <MakingTile
          key={entry.threadId}
          making={entry}
          workspaceId={workspaceId}
        />
      ))}
      {artifacts.map((artifact) => (
        <ArtifactTile
          key={artifact.id}
          artifact={artifact}
          sidebar={sidebar}
          making={madeIn(making, artifact)}
        />
      ))}
    </>
  );
}

/** The latest ones on one line, under the field. */
function Recent(props: Found & { onAll: () => void }) {
  const { t } = useTranslation("artifacts");
  return (
    <>
      <header className="m-mkhead">
        <h2>{t("list.recent")}</h2>
        <button type="button" className="m-mkmore" onClick={props.onAll}>
          {t("list.seeAll")}
        </button>
      </header>
      <div className="m-gridf m-mkline">
        <Tiles
          {...props}
          artifacts={props.artifacts.slice(0, 10)}
          started={startedIn(props)}
        />
      </div>
    </>
  );
}

/** Every creation one may open in the space, newest first (D-121). */
function Library(
  props: Found & { onLess: () => void; onVersions: () => void },
) {
  const { artifacts, making, workspaceId } = props;
  const { t } = useTranslation("artifacts");
  const [filter, setFilter] = useState<GalleryFilter>("all");
  const [search, setSearch] = useState("");
  const wanted = search.trim().toLocaleLowerCase();
  const matches = ({ title }: { title: string }) =>
    title.toLocaleLowerCase().includes(wanted);
  const shown = artifacts.filter(
    (artifact) => matchesFilter(filter, artifact) && matches(artifact),
  );
  // Its kind is not known yet: only found among all of them.
  const started =
    filter === "all" ? startedIn({ artifacts, making }).filter(matches) : [];
  return (
    <>
      <header className="m-mkhead">
        <IconButton
          name="back"
          label={t("list.collapse")}
          onClick={props.onLess}
        />
        <h2>{t("list.title")}</h2>
        <button type="button" className="m-mkmore" onClick={props.onVersions}>
          {t("list.versions")}
        </button>
      </header>
      <SearchField
        placeholder={t("list.search")}
        value={search}
        onChange={setSearch}
      />
      <Chips
        label={t("list.title")}
        value={filter}
        options={galleryFilters.map((id) => ({ id, label: t(`list.${id}`) }))}
        onChange={setFilter}
      />
      {shown.length + started.length === 0 ? (
        <p className="m-hint2 p-[21px]">
          {t(filter === "documents" ? "list.noDocuments" : "list.noMatch")}
        </p>
      ) : (
        <div className="m-gridf">
          <Tiles
            artifacts={shown}
            started={started}
            making={making}
            workspaceId={workspaceId}
          />
        </div>
      )}
    </>
  );
}

/** Make an app or a design in a sentence, and find again those already made. */
export function ArtifactsPage({
  workspaceId,
  artifact,
  onCloseArtifact,
}: {
  workspaceId: string;
  /** An artifact opened from outside, over the gallery. */
  artifact?: string | undefined;
  onCloseArtifact?: (() => void) | undefined;
}) {
  const { t } = useTranslation("artifacts");
  const [all, setAll] = useState(false);
  const [templates, setTemplates] = useState(false);
  const [versions, setVersions] = useState(false);
  const list = useArtifacts(workspaceId);
  const found = {
    ...(list.data ?? { artifacts: [], making: [] }),
    workspaceId,
  };
  const { artifacts, making } = found;
  const some = artifacts.length + making.length > 0;
  return (
    <SpacePage workspaceId={workspaceId} className="m-mkpage">
      <ToolsBack workspaceId={workspaceId} />
      <h1 className="sr-only">{t("list.title")}</h1>
      {all ? null : (
        <CreateHere
          workspaceId={workspaceId}
          onModels={() => setTemplates(true)}
        />
      )}
      {list.isError ? (
        <p role="alert" className="m-err-text py-[13px]">
          {errorText(list.error)}
        </p>
      ) : null}
      {some && all ? (
        <Library
          {...found}
          onLess={() => setAll(false)}
          onVersions={() => setVersions(true)}
        />
      ) : null}
      {some && !all ? <Recent {...found} onAll={() => setAll(true)} /> : null}
      <GalleryLayers
        workspaceId={workspaceId}
        artifacts={artifacts}
        making={making}
        versions={versions}
        onVersions={setVersions}
        templates={templates}
        onTemplates={setTemplates}
        artifact={artifact}
        onCloseArtifact={onCloseArtifact}
      />
    </SpacePage>
  );
}
