import { Link, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { GoalsWaiting } from "../goals/goals-waiting.tsx";
import { sideHeadingClass, sideLinkClass } from "../ui/woven.ts";
import { useHiddenSpaces } from "./hidden-spaces.ts";
import { SpaceIcon, type SpaceKey } from "./space-icon.tsx";
import { SpacePins } from "./space-pins.tsx";

export type { SpaceKey } from "./space-icon.tsx";

/** Private and shared spaces first, in the same order; workspace tools follow. */
export const spaces = [
  { key: "tasks", to: "/w/$workspaceId/tasks" },
  { key: "library", to: "/w/$workspaceId/library" },
  { key: "agenda", to: "/w/$workspaceId/agenda" },
  { key: "workflows", to: "/w/$workspaceId/workflows" },
  // Kept as a space until the vault moves into the library (slice 31, T7).
  { key: "safe", to: "/w/$workspaceId/safe" },
  { key: "org", to: "/w/$workspaceId/org" },
  { key: "code", to: "/w/$workspaceId/code" },
  { key: "artifacts", to: "/w/$workspaceId/artifacts" },
] as const satisfies readonly { key: SpaceKey; to: string }[];

/** The workspace's spaces above its rooms; « ⋯ » hides or pins each. */
export function SpaceLinks({
  workspaceId,
  title,
  only,
}: {
  workspaceId: string;
  title?: string;
  /** The spaces offered; all of them by default. */
  only?: readonly SpaceKey[];
}) {
  const { t } = useTranslation("rooms");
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
        {offered
          .filter((space) => !hidden.includes(space.key))
          .map((space) => (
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
