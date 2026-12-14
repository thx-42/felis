import { Link, useRouter, useSearch } from "@tanstack/react-router";
import { type CSSProperties, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { desktopBridge } from "../desktop/bridge.ts";
import { cn } from "../lib/cn.ts";
import { useMe } from "../onboarding/queries.ts";
import { CloseIcon } from "../ui/close-icon.tsx";
import { AccountPage } from "./account-page.tsx";
import { CatPage } from "./cat-page.tsx";
import { ComputersPage } from "./computers-page.tsx";
import { MachinesPage } from "./machines-page.tsx";
import { useMachineList } from "./machines-queries.ts";
import { McpPage } from "./mcp/mcp-page.tsx";
import { ProvidersPage } from "./providers-page.tsx";
import { ResourcesPage } from "./resources-page.tsx";
import { pageBeforeSettings } from "./return-to.ts";
import { SensorsPage } from "./sensors-page.tsx";
import {
  menuSection,
  type SettingsSection,
  settingsSections,
} from "./settings-sections.ts";
import { ThisMacPage } from "./this-mac-page.tsx";
import { UpdatesPage } from "./updates-page.tsx";
import { VoicePage } from "./voice-page.tsx";

/** Whether a page of the menu concerns this person, in this window. */
function isShown(
  entry: (typeof settingsSections)[number],
  { isAdmin, inDesktop }: { isAdmin: boolean; inDesktop: boolean },
): boolean {
  if (entry.group === "instance") return isAdmin;
  if (entry.id === "mac") return inDesktop;
  // The instance's version for its administrator, the app's for anyone.
  return entry.id !== "updates" || isAdmin || inDesktop;
}

function SettingsNav({ current }: { current: SettingsSection }) {
  const { t } = useTranslation("settings");
  const workspace = useMe().data?.workspaces[0];
  const page = menuSection(current);
  // The instance group is for administrators: hidden when the server refuses.
  const isAdmin = useMachineList().data !== null;
  // The Mac app sets the bridge; the rest of the app group shows in a browser too.
  const inDesktop = desktopBridge() !== undefined;
  const sections = settingsSections.filter((entry) =>
    isShown(entry, { isAdmin, inDesktop }),
  );
  const groups = [...new Set(sections.map((entry) => entry.group))];
  return (
    <nav
      aria-label={t("screen.navLabel")}
      className="flex gap-1 overflow-x-auto border-b border-line bg-panel p-2 md:flex-col md:gap-5 md:overflow-y-auto md:border-r md:border-b-0 md:px-3.5 md:py-7"
    >
      {groups.map((group) => (
        <div key={group} className="flex gap-0.5 md:flex-col">
          <h2 className="eyebrow hidden min-w-0 items-center gap-2 px-2.5 pb-2 md:flex">
            {group === "workspace" && workspace ? (
              <>
                <i
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-[3px] bg-[var(--ws)]"
                  style={{ "--ws": workspace.color } as CSSProperties}
                />
                <span
                  className="truncate"
                  title={t("groups.workspaceNamed", { name: workspace.name })}
                >
                  {t("groups.workspaceNamed", { name: workspace.name })}
                </span>
              </>
            ) : (
              t(`groups.${group}`)
            )}
          </h2>
          {sections
            .filter((entry) => entry.group === group)
            .map((entry) => (
              <Link
                key={entry.id}
                to="/settings"
                search={{ section: entry.id }}
                // Sections do not stack in history: closing goes back out.
                replace
                aria-current={entry.id === page ? "page" : undefined}
                className={cn(
                  "nav-item whitespace-nowrap max-md:min-h-[var(--touch)]",
                  entry.id === page && "on",
                )}
              >
                {t(`sections.${entry.id}`)}
              </Link>
            ))}
        </div>
      ))}
    </nav>
  );
}

/** The mockup's settings: their own full screen, closed with "Close" or Escape. */
export function SettingsScreen() {
  const { t } = useTranslation(["settings", "shell"]);
  const { section = "profile" } = useSearch({ from: "/app/settings" });
  const router = useRouter();
  // History is not trusted: a refused leave can leave it pointing here.
  const close = () => router.history.push(pageBeforeSettings());
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Escape in a dialog (the search) closes the dialog, not the settings.
      const inDialog =
        event.target instanceof Element && event.target.closest("dialog");
      if (event.key === "Escape" && !inDialog) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-bg text-ink md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <SettingsNav current={section} />
      <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto">
        <h1 className="sr-only">{t("screen.title")}</h1>
        <button
          type="button"
          onClick={close}
          aria-label={t("screen.closeLabel")}
          title={t("screen.closeTitle")}
          className="icon-btn absolute right-5 top-5 z-10 w-auto gap-2 px-2 max-md:right-3 max-md:top-2 max-md:min-h-[var(--touch)] max-md:min-w-[var(--touch)]"
        >
          <CloseIcon />
          <span className="kbd max-md:hidden">{t("shell:search.escape")}</span>
        </button>
        <div
          className={cn(
            "mx-auto flex w-full flex-1 flex-col px-6 pb-10 pt-14 max-md:px-4",
            // Computers and their usage stand side by side.
            section === "computers" ? "max-w-[1120px]" : "max-w-[760px]",
          )}
        >
          {section === "providers" ? (
            <ProvidersPage />
          ) : section === "computers" ? (
            <ComputersPage />
          ) : section === "mcp" ? (
            <McpPage />
          ) : section === "sensors" ? (
            <SensorsPage />
          ) : section === "resources" ? (
            <ResourcesPage />
          ) : section === "machines" ? (
            <MachinesPage />
          ) : section === "mac" ? (
            <ThisMacPage />
          ) : section === "voice" ? (
            <VoicePage />
          ) : section === "updates" ? (
            <UpdatesPage />
          ) : section === "chat" ? (
            <CatPage />
          ) : (
            <AccountPage section={section} />
          )}
        </div>
      </div>
    </div>
  );
}
