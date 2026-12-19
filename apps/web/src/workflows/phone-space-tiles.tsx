import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { GoalsWaiting } from "../goals/goals-waiting.tsx";
import { MoreIcon, SpaceIcon, type SpaceKey } from "./space-icon.tsx";

export type HomeSpace = {
  key: SpaceKey;
  to:
    | "/w/$workspaceId/tasks"
    | "/w/$workspaceId/library"
    | "/w/$workspaceId/agenda"
    | "/w/$workspaceId/workflows"
    | "/w/$workspaceId/org"
    | "/w/$workspaceId/code"
    | "/w/$workspaceId/artifacts"
    | "/w/$workspaceId/safe";
  here: boolean;
};

const tileClass =
  "flex h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-xl bg-surface px-1 text-center text-xs font-medium text-ink-2 hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export function PhoneTile({
  workspaceId,
  space,
}: {
  workspaceId: string;
  space: HomeSpace;
}) {
  const { t } = useTranslation("rooms");
  return (
    <Link
      to={space.to}
      params={{ workspaceId }}
      aria-current={space.here ? "page" : undefined}
      className={`${tileClass} no-underline aria-[current=page]:bg-hover aria-[current=page]:text-ink`}
    >
      <SpaceIcon space={space.key} className="size-[18px]" />
      <span className="max-w-full truncate">{t(`spaces.${space.key}`)}</span>
    </Link>
  );
}

export function PhoneMore({
  workspaceId,
  rest,
}: {
  workspaceId: string;
  rest: readonly HomeSpace[];
}) {
  const { t } = useTranslation("rooms");
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        aria-label={t("spaces.more")}
        title={t("spaces.more")}
        className={`${tileClass} data-[state=open]:bg-hover data-[state=open]:text-ink`}
      >
        <MoreIcon className="size-[18px]" />
        <span className="max-w-full truncate">{t("spaces.more")}</span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="pop z-30 min-w-52 max-w-72 p-1 text-ink"
        >
          {rest.map((space) => (
            <DropdownMenu.Item key={space.key} asChild>
              <Link
                to={space.to}
                params={{ workspaceId }}
                aria-current={space.here ? "page" : undefined}
                className="flex min-h-11 cursor-pointer select-none items-center gap-2.5 rounded-sm px-3 text-sm font-medium text-ink-2 no-underline outline-none data-[highlighted]:bg-hover data-[highlighted]:text-ink aria-[current=page]:text-ink focus-visible:ring-2 focus-visible:ring-accent"
              >
                <SpaceIcon space={space.key} />
                <span className="min-w-0 flex-1 truncate">
                  {t(`spaces.${space.key}`)}
                </span>
                {space.key === "tasks" ? (
                  <GoalsWaiting workspaceId={workspaceId} />
                ) : null}
              </Link>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
