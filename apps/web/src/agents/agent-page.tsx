import {
  type AgentDetail,
  type AgentPage as AgentPageData,
  agentPageSchema,
} from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ArtifactPreview } from "../artifacts/artifact-preview.tsx";
import { type ArtifactView, useArtifact } from "../artifacts/queries.ts";
import { BackButton } from "../kit/back.tsx";
import { Box, Dither } from "../kit/bits.tsx";
import { skin } from "../kit/hue.ts";
import { api } from "../lib/api.ts";
import { errorText } from "../settings/errors.ts";
import { Face } from "../shell/faces.tsx";
import { SpacePage } from "../shell/space-page.tsx";
import { useWhere } from "../shell/where.ts";
import {
  AskAction,
  OpenCodeRow,
  VisibilityRow,
} from "./agent-page-actions.tsx";
import { useAgent } from "./queries.ts";

function useAgentPage(agentId: string) {
  return useQuery({
    queryKey: ["agent-page", agentId],
    queryFn: () =>
      api(`/api/agents/${encodeURIComponent(agentId)}/page`, agentPageSchema),
  });
}

function PageHeader({
  detail,
  title,
  stats,
}: {
  detail: AgentDetail;
  title: string;
  stats: AgentPageData["stats"];
}) {
  const { t } = useTranslation("agents");
  const { header } = detail.file;
  return (
    <div className="m-pan" style={skin({ h: header.appearance.hue })}>
      <Dither />
      <div className="m-flx">
        <Face size={58} who={header} />
        <span className="m-gr">
          <h3 style={{ fontSize: 24 }}>{header.name}</h3>
          <p>{title}</p>
        </span>
      </div>
      <div className="m-ust" style={{ marginTop: 16 }}>
        <span>
          <b>{stats.tasksDoneThisMonth}</b>{" "}
          {t("page.stats.tasksDone", { count: stats.tasksDoneThisMonth })}
        </span>
        <span>
          <b>{stats.tasksInProgress}</b>{" "}
          {t("page.stats.tasksInProgress", { count: stats.tasksInProgress })}
        </span>
        <span>
          <b>{stats.answersThisMonth}</b>{" "}
          {t("page.stats.answers", { count: stats.answersThisMonth })}
        </span>
      </div>
    </div>
  );
}

function PagePreview({ view }: { view: ArtifactView }) {
  return (
    <div
      className="m-apc flex"
      style={{
        width: "100%",
        height: "min(640px, 70vh)",
        minHeight: 320,
      }}
    >
      <ArtifactPreview view={view} signedIn member />
    </div>
  );
}

function WithPage({
  detail,
  page,
  artifactId,
}: {
  detail: AgentDetail;
  page: AgentPageData;
  artifactId: string;
}) {
  const { t } = useTranslation(["agents", "common"]);
  const view = useArtifact(artifactId);
  if (view.error) {
    return (
      <p role="alert" className="m-err">
        {t("page.loadError")}
      </p>
    );
  }
  if (view.data === undefined) {
    return <p className="m-hint2">{t("common:loading")}</p>;
  }
  return (
    <>
      <PagePreview view={view.data} />
      <Box>
        <AskAction detail={detail} page={page} />
        <OpenCodeRow detail={detail} artifactId={artifactId} />
        <VisibilityRow agentId={detail.id} artifact={view.data.artifact} />
      </Box>
    </>
  );
}

function WithoutPage({
  detail,
  page,
}: {
  detail: AgentDetail;
  page: AgentPageData;
}) {
  const { t } = useTranslation("agents");
  return (
    <>
      <p className="m-hint2">
        {t("page.empty", { name: detail.file.header.name })}
      </p>
      <Box>
        <AskAction detail={detail} page={page} />
      </Box>
    </>
  );
}

/** « La page de X »: what the agent draws, its numbers, and the way to ask it. */
export function AgentPage({ agentId }: { agentId: string }) {
  const { t } = useTranslation(["agents", "common"]);
  const navigate = useNavigate();
  const where = useWhere();
  const detail = useAgent(agentId);
  const page = useAgentPage(agentId);
  const error = detail.error ?? page.error;
  if (detail.data === undefined || page.data === undefined) {
    return (
      <SpacePage
        workspaceId={detail.data?.workspaceId ?? where.workspaceId ?? ""}
      >
        {error === null ? (
          <p className="m-emp">{t("common:loading")}</p>
        ) : (
          <p role="alert" className="m-err">
            {errorText(error)}
          </p>
        )}
      </SpacePage>
    );
  }
  const { header } = detail.data.file;
  return (
    <SpacePage workspaceId={detail.data.workspaceId}>
      <div className="m-stg m-set">
        <BackButton
          onClick={() =>
            void navigate({
              to: "/agents/$agentId",
              params: { agentId: detail.data.id },
              search: { tab: "instructions" },
            })
          }
        >
          {t("page.back")}
        </BackButton>
        <div className="m-stgh">
          <h1>{t("page.title", { name: header.name })}</h1>
        </div>
        <PageHeader
          detail={detail.data}
          title={page.data.title}
          stats={page.data.stats}
        />
        {page.data.artifactId === null ? (
          <WithoutPage detail={detail.data} page={page.data} />
        ) : (
          <WithPage
            detail={detail.data}
            page={page.data}
            artifactId={page.data.artifactId}
          />
        )}
      </div>
    </SpacePage>
  );
}
