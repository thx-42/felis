import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Tabs } from "../kit/controls.tsx";
import { type ProviderTab, providerTabs } from "./provider-tabs.ts";
import { useMenuContext } from "./settings-list.tsx";

/** The accounts, the web search and the rented machines; what they used and may use are pages of their own. */
export function ProviderTabs({
  workspaceId,
  personal,
  tab,
}: {
  workspaceId: string;
  personal: boolean;
  tab: ProviderTab;
}) {
  const { t } = useTranslation("settings");
  const navigate = useNavigate();
  const go = (next: ProviderTab) => {
    const search = { section: "providers", tab: next } as const;
    void navigate(
      personal
        ? { to: "/settings", search, replace: true }
        : {
            to: "/w/$workspaceId/settings",
            params: { workspaceId },
            search,
            replace: true,
          },
    );
  };
  return (
    <Tabs
      label={t("menu.providers.name")}
      value={tab}
      options={providerTabs
        .filter((one) => one !== "usage" && one !== "limits")
        .map((id) => ({ id, label: t(`providerTabs.${id}`) }))}
      onChange={go}
    />
  );
}

export type MachineTab = "machines" | "mac" | "computers";

/** The machines of the instance, this computer, and the agents' own computers. */
export function MachineTabs({
  workspaceId,
  tab,
}: {
  workspaceId: string | undefined;
  tab: MachineTab;
}) {
  const { t } = useTranslation("settings");
  const navigate = useNavigate();
  const { isAdmin, inDesktop, sections } = useMenuContext(workspaceId);
  const shown = {
    machines: isAdmin,
    mac: inDesktop,
    computers: sections.includes("computers"),
  };
  const options = (["machines", "mac", "computers"] as const)
    .filter((id) => shown[id] || id === tab)
    .map((id) => ({ id, label: t(`machineTabs.${id}`) }));
  if (options.length < 2) return null;
  const go = (next: MachineTab) =>
    void navigate(
      next === "computers"
        ? {
            to: "/w/$workspaceId/settings",
            params: { workspaceId: workspaceId ?? "" },
            search: { section: next },
            replace: true,
          }
        : { to: "/settings", search: { section: next }, replace: true },
    );
  return (
    <Tabs
      label={t("menu.machines.name")}
      value={tab}
      options={options}
      onChange={go}
    />
  );
}
