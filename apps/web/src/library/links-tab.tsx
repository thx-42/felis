import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import {
  useKnowledge,
  useReadAll,
  useRebuildKnowledge,
} from "./knowledge-queries.ts";
import { LibraryHeaderPortal } from "./library-header.tsx";
import { LinksView } from "./links-view.tsx";

function Actions({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("rooms");
  const graph = useKnowledge(workspaceId).data;
  const rebuild = useRebuildKnowledge(workspaceId);
  const readAll = useReadAll(workspaceId);
  const files = graph?.nodes.filter((n) => n.kind === "file").length ?? 0;
  const cards =
    graph?.nodes.filter((n) => n.kind === "person" || n.kind === "company")
      .length ?? 0;
  const error = rebuild.error ?? readAll.error;
  return (
    <LibraryHeaderPortal>
      {graph ? (
        <span className="t3 text-[13px] max-md:hidden">
          {t("library.links.stats", {
            files,
            cards,
            links: graph.edges.length,
          })}
        </span>
      ) : null}
      {error ? (
        <span role="alert" className="text-xs text-danger">
          {errorText(error)}
        </span>
      ) : null}
      <Button
        size="sm"
        variant="ghost"
        disabled={rebuild.isPending}
        title={t("library.links.rebuildHint")}
        onClick={() => rebuild.mutate()}
      >
        {t("library.links.rebuild")}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={readAll.isPending}
        title={t("library.links.readAllHint")}
        onClick={() => readAll.mutate()}
      >
        {readAll.data
          ? t("library.links.readAllDone", { count: readAll.data.count })
          : t("library.links.readAll")}
      </Button>
    </LibraryHeaderPortal>
  );
}

/** The library's links, full screen (D-311). */
export function LinksTab({ workspaceId }: { workspaceId: string }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Actions workspaceId={workspaceId} />
      <LinksView workspaceId={workspaceId} />
    </div>
  );
}
