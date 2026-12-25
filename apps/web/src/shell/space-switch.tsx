import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSpaceAgents } from "../dms/use-space-agents.ts";
import { Icon } from "../kit/icon.tsx";
import { useMe } from "../onboarding/queries.ts";
import { useSpace } from "../space/queries.ts";
import { Face, SpaceTile } from "./faces.tsx";
import { useSpaceNews } from "./space-news.ts";
import { SpaceSheet } from "./space-sheet.tsx";

/** Where one is, and the way to every other space. */
export function SpaceSwitch({
  workspaceId,
}: {
  workspaceId: string | undefined;
}) {
  const { t } = useTranslation(["shell", "rooms"]);
  const [open, setOpen] = useState(false);
  const own = useSpace()?.id;
  const { mine } = useSpaceAgents(undefined);
  const space = useMe().data?.workspaces.find(({ id }) => id === workspaceId);
  const elsewhere = Object.entries(useSpaceNews()).some(
    ([id, count]) => id !== workspaceId && id !== own && count > 0,
  );
  const name = space?.name ?? t("rooms:spaces.mine");
  return (
    <>
      <button
        type="button"
        className="m-spc"
        data-tour="spaces"
        aria-label={t("shell:spaces.switch", { name })}
        onClick={() => setOpen(true)}
      >
        {space ? (
          <SpaceTile space={space} />
        ) : mine === undefined ? null : (
          <Face who={mine.agent} size={32} />
        )}
        <span className="m-nmw">{name}</span>
        <Icon name="down" />
        {elsewhere ? (
          <span className="m-dot" title={t("shell:spaces.elsewhere")} />
        ) : null}
      </button>
      {open ? (
        <SpaceSheet workspaceId={workspaceId} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}
