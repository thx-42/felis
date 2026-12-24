import type { Workspace } from "@felis/shared";
import { useNavigate, useSearch } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMe } from "../onboarding/queries.ts";
import { CodePage } from "../settings/code-page.tsx";
import { ComputersPage } from "../settings/computers-page.tsx";
import { GatewayPage } from "../settings/gateway/gateway-page.tsx";
import { McpPage } from "../settings/mcp/mcp-page.tsx";
import { ProvidersPage } from "../settings/providers-page.tsx";
import { ResourcesPage } from "../settings/resources-page.tsx";
import { SensorsPage } from "../settings/sensors-page.tsx";
import { SettingsList } from "../settings/settings-list.tsx";
import { menuKey } from "../settings/settings-menu.ts";
import { ActivityPage } from "./activity-page.tsx";
import { SettingsFrame, SettingsPane } from "./frame.tsx";
import { LeaveSettings } from "./leave-settings.tsx";
import { MembersPage } from "./members-page.tsx";
import { type People, usePeople } from "./queries.ts";
import { RolesPage } from "./roles-page.tsx";
import { WorkspaceGeneral } from "./workspace-general.tsx";
import { WorkspaceIngest } from "./workspace-ingest.tsx";
import { sectionsFor, type WorkspaceSection } from "./workspace-sections.ts";

type PageProps = {
  workspaceId: string;
  people: People;
  onBack: () => void;
};

/** Pages that bring their own frame, with a button beside their title. */
const framed: Partial<
  Record<WorkspaceSection, (props: PageProps) => ReactNode>
> = {
  code: CodePage,
  members: MembersPage,
  computers: ComputersPage,
  gateway: GatewayPage,
  activity: ActivityPage,
};

/** What the workspace uses: pages that already know how to show themselves. */
const tools: Partial<
  Record<WorkspaceSection, (props: { workspaceId: string }) => ReactNode>
> = {
  mcp: McpPage,
  sensors: SensorsPage,
  resources: ResourcesPage,
  intake: WorkspaceIngest,
};

function Page({
  workspace,
  people,
  section,
}: {
  workspace: Workspace;
  people: People;
  section: WorkspaceSection;
}) {
  const { t } = useTranslation("settings");
  const { role, tab } = useSearch({ from: "/app/w/$workspaceId/settings" });
  const navigate = useNavigate();
  const go = (search: { section?: WorkspaceSection; role?: string }) =>
    void navigate({
      to: "/w/$workspaceId/settings",
      params: { workspaceId: workspace.id },
      search,
      replace: true,
    });
  const props = { workspaceId: workspace.id, people, onBack: () => go({}) };
  if (section === "general")
    return (
      <WorkspaceGeneral
        key={workspace.id}
        workspace={workspace}
        onBack={props.onBack}
      />
    );
  if (section === "roles")
    return (
      <RolesPage
        {...props}
        roleId={role}
        onChoose={(id) => go({ section, ...(id && { role: id }) })}
      />
    );
  if (section === "providers")
    return <ProvidersPage {...props} tab={tab ?? "accounts"} />;
  const Framed = framed[section];
  if (Framed) return <Framed {...props} />;
  const Tool = tools[section];
  return (
    <SettingsPane
      title={t(`menu.${menuKey(section, tab)}.name`)}
      onBack={props.onBack}
    >
      {Tool ? <Tool workspaceId={workspace.id} /> : null}
    </SettingsPane>
  );
}

/** A workspace's settings: what it is, who is there, what it uses (D-244). */
export function WorkspaceSettingsScreen({
  workspaceId,
}: {
  workspaceId: string;
}) {
  const { t } = useTranslation(["settings", "manage", "common"]);
  const { section, tab } = useSearch({ from: "/app/w/$workspaceId/settings" });
  const workspace = useMe().data?.workspaces.find(
    (entry) => entry.id === workspaceId,
  );
  const people = usePeople(workspaceId);
  const sections = people ? sectionsFor(people.book, people.self) : [];
  const chosen = section && sections.includes(section) ? section : undefined;
  const current = chosen ?? sections[0];
  return (
    <SettingsFrame
      workspaceId={workspaceId}
      label={t("settings:screen.navLabel")}
      title={t("settings:screen.title")}
      open={chosen !== undefined}
      above={<LeaveSettings />}
      list={
        <SettingsList
          workspaceId={workspaceId}
          current={current && menuKey(current, tab)}
        />
      }
    >
      {workspace && people ? (
        current ? (
          <Page workspace={workspace} people={people} section={current} />
        ) : (
          <p className="m-none">{t("manage:noRight")}</p>
        )
      ) : (
        <p className="m-none">{t("common:loading")}</p>
      )}
    </SettingsFrame>
  );
}
