import { libraryConfidenceSchema } from "@felis/shared";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Pix } from "../kit/bits.tsx";
import { FieldRow, Row } from "../kit/row.tsx";
import { isReading, useDocuments } from "../library/document-queries.ts";
import {
  useLibraryConfidence,
  useReadAll,
  useRebuildKnowledge,
  useSaveLibraryConfidence,
} from "../library/knowledge-queries.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { WorkspaceIntake } from "./workspace-intake.tsx";

function Reading({ left }: { left: number }) {
  const { t } = useTranslation("manage");
  return (
    <span
      className="flex items-center gap-2 text-[13px] text-ink-2"
      role="status"
    >
      <Pix />
      <span className="shimmer">
        {t("general.ingest.reading", { count: left })}
      </span>
    </span>
  );
}

function ConfidenceEditor({
  workspaceId,
  initial,
}: {
  workspaceId: string;
  initial: number;
}) {
  const { t } = useTranslation("manage");
  const save = useSaveLibraryConfidence(workspaceId);
  const [text, setText] = useState(String(initial));
  const parsed = Number(text);
  const valid = libraryConfidenceSchema.safeParse({
    threshold: parsed,
  }).success;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid || save.isPending) return;
    save.mutate(parsed);
  };
  const wrong = !valid
    ? t("general.ingest.confidenceInvalid")
    : save.isError
      ? errorText(save.error)
      : undefined;
  return (
    <form onSubmit={submit}>
      <FieldRow
        title={t("general.ingest.confidence")}
        text={
          <span id="library-confidence-hint">
            {t("general.ingest.confidenceHint")}
          </span>
        }
        htmlFor="library-confidence"
      >
        <input
          id="library-confidence"
          type="number"
          min={1}
          max={100}
          step={1}
          inputMode="numeric"
          aria-invalid={!valid}
          aria-describedby="library-confidence-hint"
          disabled={save.isPending}
          value={text}
          className="m-short"
          onChange={(event) => {
            save.reset();
            setText(event.target.value);
          }}
        />
        <span className="m-val">{t("general.ingest.confidenceUnit")}</span>
        <Button size="sm" type="submit" disabled={!valid || save.isPending}>
          {t(
            save.isSuccess
              ? "general.ingest.confidenceSaved"
              : "general.ingest.confidenceSave",
          )}
        </Button>
      </FieldRow>
      {wrong === undefined ? null : (
        <p role="alert" className="m-err">
          {wrong}
        </p>
      )}
    </form>
  );
}

function ConfidenceField({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["manage", "common"]);
  const confidence = useLibraryConfidence(workspaceId);
  if (confidence.isPending) {
    return (
      <span role="status" className="t3">
        {t("common:loading")}
      </span>
    );
  }
  if (confidence.isError) {
    return (
      <span role="alert" className="m-err">
        {errorText(confidence.error)}
      </span>
    );
  }
  return (
    <ConfidenceEditor
      key={workspaceId}
      workspaceId={workspaceId}
      initial={confidence.data.threshold}
    />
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
    <>
      <WorkspaceIntake workspaceId={workspaceId} />
      <Box title={t("general.ingest.readingTitle")}>
        <ConfidenceField workspaceId={workspaceId} />
        <Row
          title={t("general.ingest.title")}
          text={`${t("general.ingest.hint")}. ${t("general.ingest.cost")}`}
          aside={
            left > 0 ? (
              <Reading left={left} />
            ) : (
              <Button
                size="sm"
                disabled={readAll.isPending || rebuild.isPending}
                onClick={() => readAll.mutate()}
              >
                {t(
                  rebuild.isSuccess
                    ? "general.ingest.done"
                    : "general.ingest.run",
                )}
              </Button>
            )
          }
        />
        {error ? (
          <p role="alert" className="m-err">
            {errorText(error)}
          </p>
        ) : null}
      </Box>
    </>
  );
}
