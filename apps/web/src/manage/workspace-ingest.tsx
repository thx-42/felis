import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { isReading, useDocuments } from "../library/document-queries.ts";
import {
  useReadAll,
  useRebuildKnowledge,
} from "../library/knowledge-queries.ts";
import { errorText } from "../settings/errors.ts";
import { SetCard } from "../settings/kit.tsx";
import { Button } from "../ui/button.tsx";

const pixels = Array.from({ length: 16 }, (_, index) => index);

function Reading({ left }: { left: number }) {
  const { t } = useTranslation("manage");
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
        {t("general.ingest.reading", { count: left })}
      </span>
    </span>
  );
}

/**
 * Reads every file of the library again, shows how many are left, and
 * recomputes the links once the last one is read. Rare and costly, so it lives
 * here rather than next to the links, and no agent can start it (D-314).
 */
export function WorkspaceIngest({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("manage");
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
  const error = readAll.error ?? rebuild.error;
  return (
    <SetCard className="min-h-0 gap-3 p-5">
      <span className="label">{t("general.ingest.title")}</span>
      <p className="t3 text-[13px]">
        {t("general.ingest.hint")}. {t("general.ingest.cost")}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {left > 0 ? (
          <Reading left={left} />
        ) : (
          <Button
            size="sm"
            disabled={readAll.isPending || rebuild.isPending}
            onClick={() => readAll.mutate()}
          >
            {t("general.ingest.run")}
          </Button>
        )}
        {left === 0 && rebuild.isSuccess ? (
          <span className="t3 text-[13px]">{t("general.ingest.done")}</span>
        ) : null}
        {error ? (
          <span role="alert" className="text-xs text-danger">
            {errorText(error)}
          </span>
        ) : null}
      </div>
    </SetCard>
  );
}
