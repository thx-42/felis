import type { Card, Place, Workspace } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { useMe } from "../onboarding/queries.ts";
import { glowWhenShown } from "./glow.ts";
import { placeTarget } from "./place-target.ts";

type PlaceCard = Extract<Card, { kind: "place" }>;

const nameKeys = {
  "account.profile": "place.names.account-profile",
  "account.security": "place.names.account-security",
  "account.preferences": "place.names.account-preferences",
  "account.providers": "place.names.account-providers",
  "account.sensors": "place.names.account-sensors",
  "account.machines": "place.names.account-machines",
  "account.mac": "place.names.account-mac",
  "account.voice": "place.names.account-voice",
  "account.updates": "place.names.account-updates",
  "workspace.general": "place.names.workspace-general",
  "workspace.members": "place.names.workspace-members",
  "workspace.roles": "place.names.workspace-roles",
  "workspace.providers": "place.names.workspace-providers",
  "workspace.computers": "place.names.workspace-computers",
  "workspace.mcp": "place.names.workspace-mcp",
  "workspace.sensors": "place.names.workspace-sensors",
  "workspace.resources": "place.names.workspace-resources",
  "workspace.workflows": "place.names.workspace-workflows",
  "workspace.library": "place.names.workspace-library",
  "workspace.artifacts": "place.names.workspace-artifacts",
  "workspace.projects": "place.names.workspace-projects",
  "workspace.agent-talks": "place.names.workspace-agent-talks",
} as const satisfies Record<Place, string>;

const frameClass =
  "flex w-full max-w-[440px] items-center gap-3.5 rounded-[var(--r)] border border-line-2 bg-surface px-3.5 py-3 text-left transition-colors";

function PlaceIcon() {
  return (
    <span className="grid size-[38px] flex-none place-items-center rounded-[10px] bg-accent/15 text-accent">
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-[19px]"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 4h18v12H3zM8 20h8M12 16v4" />
      </svg>
    </span>
  );
}

function Chevron() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="ml-auto size-4 flex-none text-ink-3"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

function PlaceText({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <span className="min-w-0">
      <span className="block text-sm font-semibold">{title}</span>
      <span className="t3 block text-xs">{subtitle}</span>
    </span>
  );
}

function WorkspaceChoices({
  place,
  title,
  workspaces,
}: {
  place: Place;
  title: string;
  workspaces: readonly Workspace[];
}) {
  const { t } = useTranslation("chat");
  return (
    <div className={frameClass}>
      <PlaceIcon />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="t3 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
          <span>{t("place.in")}</span>
          {workspaces.map((workspace, index) => {
            const target = placeTarget(place, workspace.id);
            if (target === null) return null;
            return (
              <Fragment key={workspace.id}>
                {index > 0 ? <span aria-hidden="true">·</span> : null}
                <Link
                  to={target.to}
                  {...(target.search === undefined
                    ? {}
                    : { search: target.search })}
                  aria-label={t("place.open", {
                    name: `${title} · ${workspace.name}`,
                  })}
                  onClick={() => glowWhenShown(place)}
                  className="chip transition-colors hover:border-accent hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {workspace.name}
                </Link>
              </Fragment>
            );
          })}
        </span>
      </span>
    </div>
  );
}

function DisabledPlace({ title, reason }: { title: string; reason: string }) {
  return (
    <div
      aria-disabled="true"
      className={`${frameClass} cursor-not-allowed opacity-50`}
    >
      <PlaceIcon />
      <PlaceText title={title} subtitle={reason} />
    </div>
  );
}

function pathText(
  place: Place,
  title: string,
  workspace: Workspace | undefined,
  t: TFunction<"chat">,
): string {
  if (!place.startsWith("workspace.")) {
    return `${t("place.account")} › ${title}`;
  }
  const name = workspace?.name ?? "";
  const target = placeTarget(place, workspace?.id);
  return target?.search === undefined
    ? `${name} › ${title}`
    : `${t("place.workspaceSettings", { workspace: name })} › ${title}`;
}

/** A place card: the screen it opens, and the way there (D-259). */
export function PlaceCardView({
  card,
  workspaceId,
}: {
  card: PlaceCard;
  workspaceId: string | undefined;
}) {
  const { t } = useTranslation("chat");
  const me = useMe();
  const workspacePlace = card.place.startsWith("workspace.");
  if (workspacePlace && me.isPending) return null;
  const workspaces = me.data?.workspaces ?? [];
  const current =
    workspaceId === undefined
      ? undefined
      : workspaces.find((entry) => entry.id === workspaceId);
  const title = t(nameKeys[card.place]);
  if (workspacePlace && current === undefined) {
    return workspaces.length === 0 ? (
      <DisabledPlace title={title} reason={t("place.noWorkspace")} />
    ) : (
      <WorkspaceChoices
        place={card.place}
        title={title}
        workspaces={workspaces}
      />
    );
  }
  const target = placeTarget(card.place, current?.id);
  if (target === null) return null;
  return (
    <Link
      to={target.to}
      {...(target.search === undefined ? {} : { search: target.search })}
      aria-label={t("place.open", { name: title })}
      onClick={() => glowWhenShown(card.place)}
      className={`${frameClass} hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`}
    >
      <PlaceIcon />
      <PlaceText
        title={title}
        subtitle={pathText(card.place, title, current, t)}
      />
      <Chevron />
    </Link>
  );
}
