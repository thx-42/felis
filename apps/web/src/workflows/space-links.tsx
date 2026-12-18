import { Link, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { GoalsWaiting } from "../goals/goals-waiting.tsx";
import { sideHeadingClass, sideLinkClass } from "../ui/woven.ts";
import { useHiddenSpaces } from "./hidden-spaces.ts";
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

/** The workspace's spaces above its rooms; « ⋯ » hides or pins each. */
export function SpaceLinks({
  workspaceId,
  title,
  only,
  withToday = true,
}: {
  workspaceId: string;
  title?: string;
  /** The spaces offered; all of them by default. */
  only?: readonly SpaceKey[];
  /** Show the Today link in the grid; false when already shown above on phone. */
  withToday?: boolean;
}) {
  const { t } = useTranslation(["rooms", "dms"]);
  const hidden = useHiddenSpaces();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const offered = spaces.filter((space) => only?.includes(space.key) ?? true);
  const heading = title ?? t("spaces.label");
  return (
    <section
      data-tour={only === undefined ? "tools" : undefined}
      className="flex flex-col gap-1"
    >
      <div className="flex items-center justify-between pr-1">
        <h3 className={sideHeadingClass}>{heading}</h3>
        <SpacePins keys={offered.map((space) => space.key)} />
      </div>
      <nav aria-label={heading} className="grid grid-cols-2 gap-x-0.5 gap-y-px">
        {withToday ? (
          <Link
            to="/messages"
            hash="today"
            aria-current={pathname === "/messages" ? "page" : undefined}
            className={sideLinkClass}
          >
            <TodayIcon />
            <span className="truncate">{t("dms:today")}</span>
          </Link>
        ) : null}
        {visibleSpaces(only, hidden).map((space) => (
          <Link
            key={space.key}
            to={space.to}
            params={{ workspaceId }}
            data-tour={space.key === "org" ? "team" : undefined}
            aria-current={
              pathname === space.to.replace("$workspaceId", workspaceId) ||
              (space.key === "org" &&
                pathname === `/w/${workspaceId}/agent-talks`)
                ? "page"
                : undefined
            }
            className={sideLinkClass}
          >
            <SpaceIcon space={space.key} />
            <span className="truncate">{t(`spaces.${space.key}`)}</span>
            {space.key === "tasks" ? (
              <GoalsWaiting workspaceId={workspaceId} className="ml-auto" />
            ) : null}
          </Link>
        ))}
      </nav>
    </section>
  );
}
