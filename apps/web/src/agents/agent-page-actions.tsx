import type { AgentDetail, AgentPage, ArtifactSummary } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useChangeArtifact } from "../artifacts/queries.ts";
import { startDraft } from "../chat/use-draft.ts";
import { useOpenDm } from "../dms/queries.ts";
import { Segmented } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";

function useAskAgent(detail: AgentDetail) {
  const open = useOpenDm();
  const client = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async (text: string) => {
      const { threadId } = await open.mutateAsync(detail.id);
      startDraft(threadId, text);
      await client.invalidateQueries({ queryKey: ["dms"] });
      await navigate({
        to: "/w/$workspaceId/t/$threadId",
        params: { workspaceId: detail.workspaceId, threadId },
      });
    },
  });
}

export function AskAction({
  detail,
  page,
}: {
  detail: AgentDetail;
  page: AgentPage;
}) {
  const { t } = useTranslation("agents");
  const ask = useAskAgent(detail);
  const hasPage = page.artifactId !== null;
  const title = hasPage ? t("page.askChange") : t("page.askDraw");
  const draft = hasPage ? t("page.changeDraft") : t("page.drawDraft");
  return (
    <>
      <Row
        title={title}
        aside={
          <Button
            variant="primary"
            size="sm"
            disabled={ask.isPending}
            aria-label={`${title} · ${t("page.ask")}`}
            onClick={() => ask.mutate(draft)}
          >
            {t("page.ask")}
          </Button>
        }
      />
      {ask.error === null ? null : (
        <p role="alert" className="m-err">
          {errorText(ask.error)}
        </p>
      )}
    </>
  );
}

export function OpenCodeRow({
  detail,
  artifactId,
}: {
  detail: AgentDetail;
  artifactId: string;
}) {
  const { t } = useTranslation("agents");
  const navigate = useNavigate();
  return (
    <Row
      title={t("page.code")}
      text={t("page.codeHint")}
      aside={
        <Button
          size="sm"
          onClick={() =>
            void navigate({
              to: "/w/$workspaceId/artifacts",
              params: { workspaceId: detail.workspaceId },
              search: { artifact: artifactId },
            })
          }
        >
          {t("page.open")}
        </Button>
      }
    />
  );
}

type PageReach = "private" | "workspace";

const reachOf = (artifact: ArtifactSummary): PageReach =>
  artifact.visibility === "private" ? "private" : "workspace";

export function VisibilityRow({
  agentId,
  artifact,
}: {
  agentId: string;
  artifact: ArtifactSummary;
}) {
  const { t } = useTranslation("agents");
  const client = useQueryClient();
  const change = useChangeArtifact(artifact.id);
  const [current, setCurrent] = useState<PageReach>(() => reachOf(artifact));
  useEffect(() => setCurrent(reachOf(artifact)), [artifact]);
  const choose = (visibility: PageReach) => {
    setCurrent(visibility);
    change.mutate(
      { visibility },
      {
        onError: () => setCurrent(reachOf(artifact)),
        onSuccess: () => {
          void client.invalidateQueries({
            queryKey: ["agent-page", agentId],
          });
        },
      },
    );
  };
  return (
    <>
      <Row
        title={t("page.visibleBy")}
        aside={
          <Segmented
            label={t("page.visibleBy")}
            value={current}
            options={[
              { id: "private", label: t("page.private") },
              { id: "workspace", label: t("page.workspace") },
            ]}
            onChange={choose}
          />
        }
      />
      {change.error === null ? null : (
        <p role="alert" className="m-err">
          {errorText(change.error)}
        </p>
      )}
    </>
  );
}
