import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { NewWorkspaceDialog } from "../app-views/add-workspace.tsx";
import { useOpenWorkspace } from "../app-views/open-workspace.ts";
import { useSpaceAgents } from "../dms/use-space-agents.ts";
import { SearchField } from "../kit/controls.tsx";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { RowButton } from "../kit/row.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { WorkspaceSettingsButton } from "../manage/settings-link.tsx";
import { useMe } from "../onboarding/queries.ts";
import { useSpace } from "../space/queries.ts";
import { Face } from "./faces.tsx";
import { SpaceList } from "./space-list.tsx";
import { useSpaceNews } from "./space-news.ts";
import { sortWorkspaces } from "./workspace-order.ts";

/** Past this many spaces, the list can be searched. */
const searchable = 6;

function OwnRow({ here, onOpen }: { here: boolean; onOpen: () => void }) {
  const { t } = useTranslation(["shell", "rooms"]);
  const { mine } = useSpaceAgents(undefined);
  return (
    <RowButton
      strong
      chevron={false}
      lead={mine === undefined ? null : <Face who={mine.agent} size={38} />}
      title={t("rooms:spaces.mine")}
      text={
        mine === undefined
          ? null
          : t("shell:spaces.alone", { name: mine.agent.name })
      }
      aside={here ? <Icon name="ok" className="text-accent" /> : null}
      onClick={onOpen}
    />
  );
}

/** Every space at once: one's own first, then the shared ones, the news on top. */
export function SpaceSheet({
  workspaceId,
  onClose,
}: {
  workspaceId: string | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation("shell");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const opener = useOpenWorkspace();
  const desktop = useDesktop();
  const own = useSpace();
  const news = useSpaceNews();
  const spaces = sortWorkspaces(useMe().data?.workspaces ?? [], news).filter(
    ({ name }) => name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const open = (id: string) => {
    onClose();
    if (desktop && id !== own?.id) void opener.open(id);
    else void navigate({ to: "/w/$workspaceId", params: { workspaceId: id } });
  };
  if (creating) return <NewWorkspaceDialog onClose={onClose} />;
  return (
    <Sheet title={t("spaces.title")} onClose={onClose}>
      {spaces.length > searchable || query !== "" ? (
        <SearchField
          placeholder={t("spaces.search")}
          value={query}
          onChange={setQuery}
        />
      ) : null}
      {own === undefined ? null : (
        <div className="m-box mt-[13px]">
          <OwnRow here={workspaceId === own.id} onOpen={() => open(own.id)} />
        </div>
      )}
      {spaces.length === 0 ? null : (
        <SpaceList
          spaces={spaces}
          news={news}
          here={workspaceId}
          onOpen={open}
        />
      )}
      {workspaceId === undefined || workspaceId === own?.id ? null : (
        <WorkspaceSettingsButton
          workspaceId={workspaceId}
          className="m-bt mb-2 w-full"
          onOpen={onClose}
        >
          {t("spaces.settings")}
        </WorkspaceSettingsButton>
      )}
      <button
        type="button"
        className="m-bt w-full"
        onClick={() => setCreating(true)}
      >
        {t("newWorkspace.title")}
      </button>
    </Sheet>
  );
}
