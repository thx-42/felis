import { useTranslation } from "react-i18next";
import { Row } from "../kit/row.tsx";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { useRebuildKnowledge } from "./knowledge-queries.ts";
import { LinksView } from "./links-view.tsx";

/** How the space's files, people and places are linked (D-311). */
export function LinksTab({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("rooms");
  const rebuild = useRebuildKnowledge(workspaceId);
  return (
    <>
      <LinksView workspaceId={workspaceId} />
      <Row
        title={t("library.links.rebuildTitle")}
        text={
          rebuild.error
            ? errorText(rebuild.error)
            : t("library.links.rebuildHint")
        }
        aside={
          <Button
            variant="secondary"
            disabled={rebuild.isPending}
            onClick={() => rebuild.mutate()}
          >
            {t("library.links.rebuild")}
          </Button>
        }
      />
    </>
  );
}
