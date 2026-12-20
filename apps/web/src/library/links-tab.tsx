import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { isReading, useDocuments } from "./document-queries.ts";
import {
  useKnowledge,
  useReadAll,
  useRebuildKnowledge,
} from "./knowledge-queries.ts";
import { LibraryHeaderPortal } from "./library-header.tsx";
import { LinksView } from "./links-view.tsx";

const pixels = Array.from({ length: 16 }, (_, index) => index);

/**
 * Reads every file again, shows how many are left, and recomputes the links
 * once the last one is read.
 */
function Ingest({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("rooms");
  const readAll = useReadAll(workspaceId);
  const rebuild = useRebuildKnowledge(workspaceId);
  const documents = useDocuments(workspaceId, "").data?.documents ?? [];
  const left = documents.filter((doc) => isReading(doc.stage)).length;
  const before = useRef(left);
  const { mutate } = rebuild;
  useEffect(() => {
    if (before.current > 0 && left === 0) mutate();
    before.current = left;
  }, [left, mutate]);
  if (left > 0)
    return (
      <span
        className="flex items-center gap-2 text-[13px] text-ink-2"
        role="status"
      >
        <span className="pix" aria-hidden="true">
          {pixels.map((key) => (
            <i key={key} />
          ))}
        </span>
        <span className="shimmer">
          {t("library.links.ingesting", { count: left })}
        </span>
      </span>
    );
  return (
    <>
      {readAll.error ? (
        <span role="alert" className="text-xs text-danger">
          {errorText(readAll.error)}
        </span>
      ) : null}
      <Button
        size="sm"
        disabled={readAll.isPending}
        title={t("library.links.readAllHint")}
        onClick={() => readAll.mutate()}
      >
        {t("library.links.readAll")}
      </Button>
    </>
  );
}

function Actions({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("rooms");
  const graph = useKnowledge(workspaceId).data;
  const rebuild = useRebuildKnowledge(workspaceId);
  const files = graph?.nodes.filter((n) => n.kind === "file").length ?? 0;
  const cards =
    graph?.nodes.filter((n) => n.kind === "person" || n.kind === "company")
      .length ?? 0;
  const error = rebuild.error;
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
      <Ingest workspaceId={workspaceId} />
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
