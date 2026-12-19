import { Link, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { GoalsWaiting } from "../goals/goals-waiting.tsx";
import { sideHeadingClass, sideLinkClass } from "../ui/woven.ts";
import { useHiddenSpaces } from "./hidden-spaces.ts";
import { PhoneMore, PhoneTile } from "./phone-space-tiles.tsx";
import { SpaceIcon, type SpaceKey, TodayIcon } from "./space-icon.tsx";
import { SpacePins } from "./space-pins.tsx";

export type { SpaceKey } from "./space-icon.tsx";

/** Private and shared spaces first, in the same order; workspace tools follow. */
export const spaces = [
  { key: "tasks", to: "/w/$workspaceId/tasks" },
  { key: "library", to: "/w/$workspaceId/library" },
  { key: "agenda", to: "/w/$workspaceId/agenda" },
  { key: "workflows", to: "/w/$workspaceId/workflows" },
  { key: "org", to: "/w/$workspaceId/org" },
  { key: "code", to: "/w/$workspaceId/code" },
  { key: "artifacts", to: "/w/$workspaceId/artifacts" },
] as const satisfies readonly { key: SpaceKey; to: string }[];

/** The vault lives in the library; kept here when the library is hidden. */
const vaultSpace = { key: "safe", to: "/w/$workspaceId/safe" } as const;

type SpaceEntry = (typeof spaces)[number] | typeof vaultSpace;

/** The spaces shown: the offered ones not hidden, plus the vault fallback. */
export function visibleSpaces(
  only: readonly SpaceKey[] | undefined,
  hidden: readonly string[],
): readonly SpaceEntry[] {
  const offered = spaces.filter((space) => only?.includes(space.key) ?? true);
  const shown = offered.filter((space) => !hidden.includes(space.key));
  const hideLibrary = hidden.includes("library");
  const offersLibrary = only === undefined || only.includes("library");
  return hideLibrary && offersLibrary ? [...shown, vaultSpace] : shown;
}

/** The phone home's four tiles; every other space stays in « Plus ». */
export function phoneTiles(visible: readonly SpaceEntry[]): {
  tiles: SpaceEntry[];
  rest: SpaceEntry[];
} {
  const tiles = (["agenda", "library", "artifacts"] as const).flatMap((key) => {
    const found =
      visible.find((space) => space.key === key) ??
      (key === "library"
        ? visible.find((space) => space.key === "safe")
        : undefined);
    return found === undefined ? [] : [found];
  });
  const used = new Set(tiles.map((space) => space.key));
  return { tiles, rest: visible.filter((space) => !used.has(space.key)) };
}

function isHere(
  pathname: string,
  workspaceId: string,
  space: SpaceEntry,
): boolean {
  return (
    pathname === space.to.replace("$workspaceId", workspaceId) ||
    (space.key === "org" && pathname === `/w/${workspaceId}/agent-talks`)
  );
}

function PhoneHome({
  workspaceId,
  heading,
  offered,
  visible,
  pathname,
}: {
  workspaceId: string;
  heading: string;
  offered: readonly { key: SpaceKey }[];
  visible: readonly SpaceEntry[];
  pathname: string;
}) {
  const { tiles, rest } = phoneTiles(visible);
  return (
    <section data-tour="tools" className="flex flex-col gap-2">
      <div className="flex items-center justify-between pr-1">
        <h3 className={sideHeadingClass}>{heading}</h3>
        <SpacePins keys={offered.map((space) => space.key)} />
      </div>
      <div className="grid grid-cols-4 gap-2">
        {tiles.map((space) => (
          <PhoneTile
            key={space.key}
            workspaceId={workspaceId}
            space={{
              key: space.key,
              to: space.to,
              here: isHere(pathname, workspaceId, space),
            }}
          />
        ))}
        <PhoneMore
          workspaceId={workspaceId}
          rest={rest.map((space) => ({
            key: space.key,
            to: space.to,
            here: isHere(pathname, workspaceId, space),
          }))}
        />
      </div>
    </section>
  );
}

function GridLink({
  workspaceId,
  space,
  pathname,
}: {
  workspaceId: string;
  space: SpaceEntry;
  pathname: string;
}) {
  const { t } = useTranslation("rooms");
  return (
    <Link
      to={space.to}
      params={{ workspaceId }}
      data-tour={space.key === "org" ? "team" : undefined}
      aria-current={isHere(pathname, workspaceId, space) ? "page" : undefined}
      className={sideLinkClass}
    >
      <SpaceIcon space={space.key} />
      <span className="truncate">{t(`spaces.${space.key}`)}</span>
      {space.key === "tasks" ? (
        <GoalsWaiting workspaceId={workspaceId} className="ml-auto" />
      ) : null}
    </Link>
  );
}

function SpaceGrid({
  workspaceId,
  heading,
  offered,
  visible,
  withToday,
  withHeading,
  pathname,
}: {
  workspaceId: string;
  heading: string;
  offered: readonly { key: SpaceKey }[];
  visible: readonly SpaceEntry[];
  withToday: boolean;
  withHeading: boolean;
  pathname: string;
}) {
  const { t } = useTranslation("dms");
  return (
    <section
      data-tour={offered.length === spaces.length ? "tools" : undefined}
      className="flex flex-col gap-1"
    >
      {withHeading ? (
        <div className="flex items-center justify-between pr-1">
          <h3 className={sideHeadingClass}>{heading}</h3>
          <SpacePins keys={offered.map((space) => space.key)} />
        </div>
      ) : null}
      <nav aria-label={heading} className="grid grid-cols-2 gap-x-0.5 gap-y-px">
        {withToday ? (
          <Link
            to="/messages"
            hash="today"
            aria-current={pathname === "/messages" ? "page" : undefined}
            className={sideLinkClass}
          >
            <TodayIcon />
            <span className="truncate">{t("today")}</span>
          </Link>
        ) : null}
        {visible.map((space) => (
          <GridLink
            key={space.key}
            workspaceId={workspaceId}
            space={space}
            pathname={pathname}
          />
        ))}
      </nav>
    </section>
  );
}

/** The workspace's spaces above its rooms; « ⋯ » hides or pins each. */
export function SpaceLinks({
  workspaceId,
  title,
  only,
  withToday = true,
  withHeading = true,
  phoneHome = false,
}: {
  workspaceId: string;
  title?: string;
  /** The spaces offered; all of them by default. */
  only?: readonly SpaceKey[];
  /** Show the Today link in the grid; false when already shown above on phone. */
  withToday?: boolean;
  /** False when the column's own header already names the group. */
  withHeading?: boolean;
  /** The phone home's four tiles, the rest behind « Plus ». */
  phoneHome?: boolean;
}) {
  const { t } = useTranslation("rooms");
  const hidden = useHiddenSpaces();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const offered = spaces.filter((space) => only?.includes(space.key) ?? true);
  const heading = title ?? t("spaces.label");
  const visible = visibleSpaces(only, hidden);
  if (phoneHome) {
    return (
      <PhoneHome
        workspaceId={workspaceId}
        heading={heading}
        offered={offered}
        visible={visible}
        pathname={pathname}
      />
    );
  }
  return (
    <SpaceGrid
      workspaceId={workspaceId}
      heading={heading}
      offered={offered}
      visible={visible}
      withToday={withToday}
      withHeading={withHeading}
      pathname={pathname}
    />
  );
}
