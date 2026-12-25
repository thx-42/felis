import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { desktopBridge } from "../desktop/bridge.ts";
import { IconTile } from "../kit/bits.tsx";
import { SearchField } from "../kit/controls.tsx";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { usePeople } from "../manage/queries.ts";
import { sectionsFor } from "../manage/workspace-sections.ts";
import { useMe, useProviders } from "../onboarding/queries.ts";
import { useSpace } from "../space/queries.ts";
import { useTour } from "../tour/tour-context.tsx";
import { useMachineList } from "./machines-queries.ts";
import {
  type MenuContext,
  type MenuEntry,
  type MenuKey,
  menuEntries,
  menuGroups,
} from "./settings-menu.ts";
import { EntryValue } from "./settings-values.tsx";

/** What the reader may open from the space around. */
export function useMenuContext(workspaceId: string | undefined): MenuContext {
  const me = useMe();
  const spaces = me.data?.workspaces ?? [];
  const own = !spaces.some(({ id }) => id === workspaceId);
  const people = usePeople(own ? undefined : workspaceId);
  const space = useSpace()?.id;
  const accounts = useProviders(space ?? "", own && space !== undefined).data;
  return {
    own,
    sections: people ? sectionsFor(people.book, people.self) : [],
    // Accounts kept in one's own space, or no workspace yet to put one in.
    ownProviders:
      (accounts ?? []).length > 0 || (me.isSuccess && spaces.length === 0),
    // Null while loading or refused: only administrators see the machines.
    isAdmin: Array.isArray(useMachineList().data),
    inDesktop: desktopBridge() !== undefined,
  };
}

function EntryLink({
  entry,
  workspaceId,
  className,
  current,
  children,
}: {
  entry: MenuEntry;
  workspaceId: string;
  className: string;
  current: boolean;
  children: ReactNode;
}) {
  const { target } = entry;
  const shared = {
    className,
    "aria-current": current ? ("page" as const) : undefined,
  };
  if (target.kind === "status")
    return (
      <Link to="/w/$workspaceId/status" params={{ workspaceId }} {...shared}>
        {children}
      </Link>
    );
  const { section, tab } = target;
  const search = { ...(tab && { tab }) };
  // Pages do not stack in history: going back leaves the settings.
  return target.kind === "own" ? (
    <Link
      to="/settings"
      search={{ section: target.section, ...search }}
      replace
      {...shared}
    >
      {children}
    </Link>
  ) : (
    <Link
      to="/w/$workspaceId/settings"
      params={{ workspaceId }}
      search={{ section: section as typeof target.section, ...search }}
      replace
      {...shared}
    >
      {children}
    </Link>
  );
}

function EntryLine({
  entry,
  workspaceId,
  current,
}: {
  entry: MenuEntry;
  workspaceId: string;
  current: boolean;
}) {
  const { t } = useTranslation("settings");
  const desktop = useDesktop();
  return (
    <EntryLink
      entry={entry}
      workspaceId={workspaceId}
      className={cn("m-row no-underline", desktop && current && "m-on")}
      current={current}
    >
      <IconTile name={entry.icon} />
      <span className="m-tx">{t(`menu.${entry.key}.name`)}</span>
      {desktop ? null : (
        <>
          <EntryValue entry={entry.key} workspaceId={workspaceId} />
          <Icon name="go" />
        </>
      )}
    </EntryLink>
  );
}

function TourLine() {
  const { t } = useTranslation("onboarding");
  const { start } = useTour();
  return (
    <button type="button" className="m-row" onClick={start}>
      <IconTile name="flag" />
      <span className="m-tx">{t("tour.replay")}</span>
    </button>
  );
}

/** Every setting on one list, found by what it is called or what it holds. */
export function SettingsList({
  workspaceId,
  current,
}: {
  workspaceId: string | undefined;
  current: MenuKey | undefined;
}) {
  const { t } = useTranslation("settings");
  const desktop = useDesktop();
  const [query, setQuery] = useState("");
  const context = useMenuContext(workspaceId);
  const space = useMe().data?.workspaces.find(({ id }) => id === workspaceId);
  const wanted = query.trim().toLocaleLowerCase();
  const shown = menuEntries(context).filter(({ key }) =>
    `${t(`menu.${key}.name`)} ${t(`menu.${key}.words`)}`
      .toLocaleLowerCase()
      .includes(wanted),
  );
  const frame = desktop ? "m-snv" : "m-box";
  return (
    <>
      <SearchField
        placeholder={t("screen.search")}
        value={query}
        onChange={setQuery}
      />
      {menuGroups.map((group) => {
        const entries = shown.filter((entry) => entry.group === group);
        if (entries.length === 0) return null;
        return (
          <section key={group}>
            <h2 className="m-sec">
              {t(`menuGroups.${group}`, { name: space?.name ?? "" })}
            </h2>
            <div className={frame}>
              {entries.map((entry) => (
                <EntryLine
                  key={entry.key}
                  entry={entry}
                  workspaceId={workspaceId ?? ""}
                  current={entry.key === current}
                />
              ))}
            </div>
          </section>
        );
      })}
      {wanted === "" ? (
        <div className={cn(frame, "mt-[18px]")}>
          <TourLine />
        </div>
      ) : shown.length === 0 ? (
        <p className="m-none">{t("screen.nothing")}</p>
      ) : null}
    </>
  );
}
