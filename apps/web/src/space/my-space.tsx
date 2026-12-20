import { useTranslation } from "react-i18next";
import { SpaceLinks } from "../workflows/space-links.tsx";
import { ownSpaces } from "./own-spaces.ts";
import { useSpace } from "./queries.ts";

/** What is one's alone, outside every workspace. */
export function MySpace({ withHeading = true }: { withHeading?: boolean }) {
  const { t } = useTranslation("rooms");
  const space = useSpace();
  if (space === undefined) return null;
  return (
    <div className="flex flex-col gap-1">
      <SpaceLinks
        workspaceId={space.id}
        title={t("spaces.mine")}
        only={ownSpaces}
        withHeading={withHeading}
      />
    </div>
  );
}
