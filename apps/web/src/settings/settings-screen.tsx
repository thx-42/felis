import { Link, useRouter, useSearch } from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { desktopBridge } from "../desktop/bridge.ts";
import { cn } from "../lib/cn.ts";
import { useMe, useProviders } from "../onboarding/queries.ts";
import { useSpace } from "../space/queries.ts";
import { CloseIcon } from "../ui/close-icon.tsx";
import { AccountPage } from "./account-page.tsx";
import { CatPage } from "./cat-page.tsx";
import { OwnGatewayPage } from "./gateway/own-gateway-page.tsx";
import { MachinesPage } from "./machines-page.tsx";
import { useMachineList } from "./machines-queries.ts";
import { ProvidersPage } from "./providers-page.tsx";
import { pageBeforeSettings } from "./return-to.ts";
import { SensorsPage } from "./sensors-page.tsx";
import {
  menuSection,
  meSearchSchema,
  type SettingsSection,
  settingsSections,
} from "./settings-sections.ts";
import { ThisMacPage } from "./this-mac-page.tsx";
import { UpdatesPage } from "./updates-page.tsx";
import { VoicePage } from "./voice-page.tsx";

/** Whether a page of the menu concerns this person, in this window. */
function isShown(
  entry: (typeof settingsSections)[number],
  {
    isAdmin,
    inDesktop,
    ownProviders,
  }: { isAdmin: boolean; inDesktop: boolean; ownProviders: boolean },
): boolean {
  if (entry.id === "providers") return ownProviders;
  if (entry.group === "instance") return isAdmin;
  if (entry.id === "mac") return inDesktop;
  // The instance's version for its administrator, the app's for anyone.
  return entry.id !== "updates" || isAdmin || inDesktop;
}

/** Accounts kept in one's own space, or no workspace yet to put one in. */
function useOwnProviders(): boolean {
  const space = useSpace();
  const me = useMe();
  const own = useProviders(space?.id ?? "", space !== undefined).data ?? [];
  return own.length > 0 || (me.isSuccess && me.data.workspaces.length === 0);
}

/** What one's own space uses, apart from any workspace. */
function OwnSpacePage({ section }: { section: "providers" | "sensors" }) {
  const { t } = useTranslation("settings");
  const space = useSpace();
  if (space === undefined) return null;
  const Page = section === "providers" ? ProvidersPage : SensorsPage;
  return (
    <div className="flex flex-col gap-6">
      <h2 className="h1">{t(`sections.${section}`)}</h2>
      <Page workspaceId={space.id} />
    </div>
  );
}

function SettingsNav({ current }: { current: SettingsSection }) {
  const { t } = useTranslation("settings");
  const page = menuSection(current);
  // The instance group is for administrators: hidden while loading or refused.
  const isAdmin = Array.isArray(useMachineList().data);
  // The Mac app sets the bridge; the rest of the app group shows in a browser too.
  const inDesktop = desktopBridge() !== undefined;
  const ownProviders = useOwnProviders() || page === "providers";
  const sections = settingsSections.filter((entry) =>
    isShown(entry, { isAdmin, inDesktop, ownProviders }),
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
            {t(`groups.${group}`)}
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
  // A workspace's page is redirected before this screen is drawn.
  const search = useSearch({ from: "/app/settings" });
  const { section = "profile" } = meSearchSchema.parse(search);
  const router = useRouter();
  // History is not trusted: a refused leave can leave it pointing here.
  const close = () => router.history.push(pageBeforeSettings());
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Escape in a dialog (the search) closes the dialog, not the settings.
      const inDialog =
        event.target instanceof Element &&
        event.target.closest('dialog, [role="dialog"]') !== null;
      if (event.key === "Escape" && !inDialog) {
        router.history.push(pageBeforeSettings());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);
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
            section === "chat" || section === "gateway"
              ? "max-w-7xl"
              : "max-w-[760px]",
          )}
        >
          {section === "providers" || section === "sensors" ? (
            <OwnSpacePage section={section} />
          ) : section === "gateway" ? (
            <OwnGatewayPage />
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
