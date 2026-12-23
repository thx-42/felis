import type { Sidebar } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { RoomGroups } from "../app-views/room-groups.tsx";
import { AgentRow } from "../dms/agent-row.tsx";
import { useSpaceAgents } from "../dms/use-space-agents.ts";
import { Dither } from "../kit/bits.tsx";
import { hueOf, skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { useMe } from "../onboarding/queries.ts";
import { useSpace } from "../space/queries.ts";
import { StatusAlert } from "../status/status-alert.tsx";
import { NightlyMark } from "../updates/nightly.tsx";
import { UpdateButton } from "../updates/update-button.tsx";
import { Account } from "./account.tsx";
import { AllSessions } from "./all-sessions.tsx";
import { PrivateTalks } from "./private-talks.tsx";
import { SpaceSwitch } from "./space-switch.tsx";
import { ToolNav } from "./tool-nav.tsx";
import { TopFaces } from "./top-faces.tsx";

function OwnList({
  workspaceId,
  threadId,
}: {
  workspaceId: string;
  threadId: string | undefined;
}) {
  const { t } = useTranslation("shell");
  const { mine, others } = useSpaceAgents(workspaceId);
  return (
    <>
      {mine === undefined ? null : (
        <>
          <h3 className="m-cat">
            <span className="pl-[22px]">{t("mine.agent")}</span>
          </h3>
          <AgentRow entry={mine} threadId={threadId} tour="dm" />
        </>
      )}
      <PrivateTalks
        workspaceId={workspaceId}
        entries={others}
        threadId={threadId}
      />
    </>
  );
}

/** The computer's column: where one is, its tools, who one talks with, oneself. */
export function Side({
  workspaceId,
  sidebar,
  threadId,
  onSearch,
}: {
  workspaceId: string;
  sidebar: Sidebar | undefined;
  threadId: string | undefined;
  onSearch: () => void;
}) {
  const { t } = useTranslation(["shell", "rooms"]);
  const own = useSpace()?.id === workspaceId;
  const space = useMe().data?.workspaces.find(({ id }) => id === workspaceId);
  return (
    <aside className="m-side" style={skin({ h: hueOf(space?.color) })}>
      <div className="m-hdx">
        <Dither className="m-r" />
        <SpaceSwitch workspaceId={workspaceId} />
        <NightlyMark />
      </div>
      <button type="button" className="m-search m-csr" onClick={onSearch}>
        <Icon name="search" />
        {t("shell:search.open")}
        <kbd>⌘K</kbd>
      </button>
      <ToolNav workspaceId={workspaceId} />
      <nav
        className="m-lst flex flex-col *:shrink-0"
        aria-label={t("rooms:navLabel")}
      >
        <AllSessions workspaceId={workspaceId} />
        {own ? (
          <OwnList workspaceId={workspaceId} threadId={threadId} />
        ) : (
          <>
            <TopFaces workspaceId={workspaceId} threadId={threadId} />
            <RoomGroups workspaceId={workspaceId} sidebar={sidebar} />
          </>
        )}
      </nav>
      <UpdateButton />
      <StatusAlert workspaceId={workspaceId} />
      <Account />
    </aside>
  );
}
