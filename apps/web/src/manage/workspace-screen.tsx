import type { Workspace } from "@felis/shared";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import type { CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMe } from "../onboarding/queries.ts";
import { ComputersPage } from "../settings/computers-page.tsx";
import { GatewayPage } from "../settings/gateway/gateway-page.tsx";
import { McpPage } from "../settings/mcp/mcp-page.tsx";
import { providerTabs } from "../settings/provider-tabs.ts";
import { ProvidersPage } from "../settings/providers-page.tsx";
import { ResourcesPage } from "../settings/resources-page.tsx";
import { SensorsPage } from "../settings/sensors-page.tsx";
import { WorkspaceFace } from "../ui/workspace-face.tsx";
import { wovenClass } from "../ui/woven.ts";
import { ActivityPage } from "./activity-page.tsx";
import {
  SettingsFrame,
  SettingsPane,
  SubTabs,
  subTabClass,
  TabFace,
  tabClass,
} from "./frame.tsx";
import { MembersPage } from "./members-page.tsx";
import { type People, usePeople } from "./queries.ts";
import { RolesPage } from "./roles-page.tsx";
import { WorkspaceGeneral } from "./workspace-general.tsx";
import {
  firstTool,
  sectionsFor,
  type WorkspaceSection,
} from "./workspace-sections.ts";

/** What the workspace uses: pages that already know how to show themselves. */
const tools: Partial<
  Record<WorkspaceSection, (props: { workspaceId: string }) => ReactNode>
> = {
  mcp: McpPage,
  sensors: SensorsPage,
  resources: ResourcesPage,
};

function Head({ workspace }: { workspace: Workspace }) {
  const { t } = useTranslation("manage");
  return (
    <div
      className={`${wovenClass} -mx-3 -mt-5 mb-2 flex items-center gap-3 px-5 pt-5 pb-4 md:-mx-3.5 md:-mt-6 md:pt-6`}
      style={{ "--ws": workspace.color } as CSSProperties}
    >
      <span className="relative grid size-10 flex-none place-items-center overflow-hidden rounded-md bg-raised text-base font-semibold">
        <WorkspaceFace workspace={workspace} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="eyebrow">{t("workspaceTitle")}</span>
        <strong className="truncate text-[17px] font-semibold tracking-[-0.01em]">
          {workspace.name}
        </strong>
      </span>
    </div>
  );
}

/** The parts of the providers' page, while it is open. */
function ProviderTabs({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("settings");
  const { tab = "usage" } = useSearch({ from: "/app/w/$workspaceId/settings" });
  return (
    <SubTabs>
      {providerTabs.map((part) => (
        <Link
          key={part}
          to="/w/$workspaceId/settings"
          params={{ workspaceId }}
          search={{ section: "providers", tab: part }}
          replace
          aria-current={part === tab ? "page" : undefined}
          className={subTabClass}
        >
          {t(`providerTabs.${part}`)}
        </Link>
      ))}
    </SubTabs>
  );
}

function Tabs({
  workspaceId,
  sections,
  current,
}: {
  workspaceId: string;
  sections: readonly WorkspaceSection[];
  current: WorkspaceSection | undefined;
}) {
  const { t } = useTranslation("manage");
  return sections.map((section, index) => (
    <div key={section} className="contents">
      {section === firstTool && index > 0 ? (
        <hr className="divider mx-2.5 my-2.5 flex-none" />
      ) : null}
      <Link
        to="/w/$workspaceId/settings"
        params={{ workspaceId }}
        search={{ section }}
        // Pages do not stack in history: closing goes back out.
        replace
        aria-current={section === current ? "page" : undefined}
        className={tabClass}
      >
        <TabFace icon={section} label={t(`sections.${section}`)} />
      </Link>
      {section === "providers" && current === "providers" ? (
        <ProviderTabs workspaceId={workspaceId} />
      ) : null}
    </div>
  ));
}

function Page({
  workspace,
  people,
  section,
}: {
  workspace: Workspace;
  people: People;
  section: WorkspaceSection;
}) {
  const { t } = useTranslation("manage");
  const { role, tab } = useSearch({ from: "/app/w/$workspaceId/settings" });
  const navigate = useNavigate();
  const go = (search: { section?: WorkspaceSection; role?: string }) =>
    void navigate({
      to: "/w/$workspaceId/settings",
      params: { workspaceId: workspace.id },
      search,
      replace: true,
    });
  const onBack = () => go({});
  if (section === "general") {
    return (
      <WorkspaceGeneral
        key={workspace.id}
        workspace={workspace}
        onBack={onBack}
      />
    );
  }
  if (section === "members") {
    return (
      <MembersPage workspaceId={workspace.id} people={people} onBack={onBack} />
    );
  }
  if (section === "roles") {
    return (
      <RolesPage
        workspaceId={workspace.id}
        people={people}
        roleId={role}
        onChoose={(id) => go({ section, ...(id && { role: id }) })}
        onBack={onBack}
      />
    );
  }
  if (section === "computers") {
    return <ComputersPage workspaceId={workspace.id} onBack={onBack} />;
  }
  if (section === "gateway") {
    return (
      <GatewayPage workspaceId={workspace.id} people={people} onBack={onBack} />
    );
  }
  if (section === "activity") {
    return (
      <ActivityPage
        workspaceId={workspace.id}
        people={people}
        onBack={onBack}
      />
    );
  }
  if (section === "providers") {
    return (
      <ProvidersPage
        workspaceId={workspace.id}
        tab={tab ?? "usage"}
        onBack={onBack}
      />
    );
  }
  const Tool = tools[section];
  return (
    <SettingsPane title={t(`sections.${section}`)} onBack={onBack}>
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
  const { t } = useTranslation(["manage", "common"]);
  const { section } = useSearch({ from: "/app/w/$workspaceId/settings" });
  const workspace = useMe().data?.workspaces.find(
    (entry) => entry.id === workspaceId,
  );
  const people = usePeople(workspaceId);
  const ready = workspace && people;
  const sections = people ? sectionsFor(people.book, people.self) : [];
  const chosen = section && sections.includes(section) ? section : undefined;
  const current = chosen ?? sections[0];
  return (
    <SettingsFrame
      label={t("manage:workspaceTitle")}
      open={chosen !== undefined}
      head={workspace ? <Head workspace={workspace} /> : null}
      tabs={
        people && sections.length === 0 ? (
          <p className="px-2.5 text-sm text-ink-3">{t("manage:noRight")}</p>
        ) : (
          <Tabs
            workspaceId={workspaceId}
            sections={sections}
            current={current}
          />
        )
      }
    >
      {ready && current ? (
        <Page workspace={workspace} people={people} section={current} />
      ) : ready ? null : (
        <p className="m-auto p-6 text-center text-sm text-ink-3">
          {t("common:loading")}
        </p>
      )}
    </SettingsFrame>
  );
}
