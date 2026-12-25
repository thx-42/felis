import type { Card, Place, Workspace } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { IconTile } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { useMe } from "../onboarding/queries.ts";
import { CardPan } from "./card-pan.tsx";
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

function PlaceText({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <span className="m-tx">
      <b>{title}</b>
      <p>{subtitle}</p>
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
    <CardPan icon="gear" title={title} className="m-plc">
      <div className="m-cks">
        <span className="text-ink-2 text-[15px]">{t("place.in")}</span>
        {workspaces.map((workspace) => {
          const target = placeTarget(place, workspace.id);
          if (target === null) return null;
          return (
            <Link
              key={workspace.id}
              to={target.to}
              {...(target.search === undefined
                ? {}
                : { search: target.search })}
              aria-label={t("place.open", {
                name: `${title} · ${workspace.name}`,
              })}
              onClick={() => glowWhenShown(place)}
              className="btn btn-sm"
            >
              {workspace.name}
            </Link>
          );
        })}
      </div>
    </CardPan>
  );
}

function DisabledPlace({ title, reason }: { title: string; reason: string }) {
  return (
    <div aria-disabled="true" className="m-box m-plc opacity-50">
      <div className="m-row">
        <IconTile name="gear" />
        <PlaceText title={title} subtitle={reason} />
      </div>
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

/** A place card: the screen it opens, and the way there (D-283). */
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
    <div className="m-box m-plc">
      <Link
        to={target.to}
        {...(target.search === undefined ? {} : { search: target.search })}
        aria-label={t("place.open", { name: title })}
        onClick={() => glowWhenShown(card.place)}
        className="m-row"
      >
        <IconTile name="gear" />
        <PlaceText
          title={title}
          subtitle={pathText(card.place, title, current, t)}
        />
        <Icon name="go" />
      </Link>
    </div>
  );
}
