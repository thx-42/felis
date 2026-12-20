import { libraryConfidenceSchema } from "@felis/shared";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { isReading, useDocuments } from "../library/document-queries.ts";
import {
  useLibraryConfidence,
  useReadAll,
  useRebuildKnowledge,
  useSaveLibraryConfidence,
} from "../library/knowledge-queries.ts";
import { errorText } from "../settings/errors.ts";
import { SetCard } from "../settings/kit.tsx";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { WorkspaceIntake } from "./workspace-intake.tsx";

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

function ConfidenceAlerts({
  valid,
  save,
}: {
  valid: boolean;
  save: ReturnType<typeof useSaveLibraryConfidence>;
}) {
  const { t } = useTranslation("manage");
  return (
    <>
      <p id="library-confidence-hint" className="t3 text-[13px]">
        {t("general.ingest.confidenceHint")}
      </p>
      {!valid ? (
        <span role="alert" className="text-xs text-danger">
          {t("general.ingest.confidenceInvalid")}
        </span>
      ) : null}
      {save.isError ? (
        <span role="alert" className="text-xs text-danger">
          {errorText(save.error)}
        </span>
      ) : null}
    </>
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
  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-2 border-line border-t pt-3"
    >
      <label htmlFor="library-confidence" className="label">
        {t("general.ingest.confidence")}
      </label>
      <span className="flex flex-wrap items-center gap-2">
        <Input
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
          className="w-20"
          onChange={(event) => {
            save.reset();
            setText(event.target.value);
          }}
        />
        <span className="t3 text-[13px]">
          {t("general.ingest.confidenceUnit")}
        </span>
        <Button size="sm" type="submit" disabled={!valid || save.isPending}>
          {t("general.ingest.confidenceSave")}
        </Button>
        {save.isSuccess ? (
          <span role="status" className="t3 text-[13px]">
            {t("general.ingest.confidenceSaved")}
          </span>
        ) : null}
      </span>
      <ConfidenceAlerts valid={valid} save={save} />
    </form>
  );
}

function ConfidenceField({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["manage", "common"]);
  const confidence = useLibraryConfidence(workspaceId);
  if (confidence.isPending) {
    return (
      <span role="status" className="t3 text-[13px]">
        {t("common:loading")}
      </span>
    );
  }
  if (confidence.isError) {
    return (
      <span role="alert" className="text-xs text-danger">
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
        <ConfidenceField workspaceId={workspaceId} />
      </SetCard>
      <WorkspaceIntake workspaceId={workspaceId} />
    </>
  );
}
