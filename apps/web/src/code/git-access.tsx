import {
  type GitAccessAskView,
  gitAccessListSchema,
  type Project,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { api, apiVoid } from "../lib/api.ts";
import { ProjectSettingsDialog } from "../projects/project-settings-dialog.tsx";
import { errorText } from "../settings/errors.ts";

/** A Git command waits for the click, two minutes at most: asks are polled often. */
const everyMs = 2000;

function useGitAccess(workspaceId: string, project: Project) {
  const client = useQueryClient();
  const url = `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(project.id)}/git/access`;
  const queryKey = ["project-git", workspaceId, project.id, "access"];
  const asks = useQuery({
    queryKey,
    queryFn: () => api(url, gitAccessListSchema),
    enabled: project.state === "running",
    refetchInterval: everyMs,
    retry: false,
  });
  const decide = useMutation({
    mutationFn: ({ askId, allow }: { askId: string; allow: boolean }) =>
      apiVoid(`${url}/${encodeURIComponent(askId)}`, {
        method: "POST",
        body: { allow },
      }),
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
  return { asks: asks.data?.asks ?? [], decide };
}

function Ask({
  ask,
  more,
  decide,
  onSettings,
}: {
  ask: GitAccessAskView;
  more: number;
  decide: ReturnType<typeof useGitAccess>["decide"];
  onSettings: () => void;
}) {
  const { t } = useTranslation("projects");
  const title = t("ide.git.access.title", { host: ask.host });
  const answer = (allow: boolean) => decide.mutate({ askId: ask.askId, allow });
  return (
    <div
      role="alertdialog"
      aria-label={title}
      className="m-pan fixed! top-16 left-1/2 z-50 w-[440px] max-w-[calc(100%-32px)] -translate-x-1/2 bg-(--panel)! shadow-2xl"
    >
      <b>
        {title} {more > 0 ? t("ide.git.access.more", { count: more }) : null}
      </b>
      <p className="m-mono break-all">{ask.command}</p>
      {ask.path === null ? null : <p className="break-all">{ask.path}</p>}
      {ask.keyName === null ? (
        <p>{t("ide.git.access.noKey")}</p>
      ) : (
        <p>
          <Trans
            t={t}
            i18nKey="ide.git.access.key"
            values={{ name: ask.keyName }}
            components={{ mono: <span className="m-mono" /> }}
          />
        </p>
      )}
      {decide.error ? (
        <p role="alert" className="m-err">
          {errorText(decide.error)}
        </p>
      ) : null}
      <div className="m-flx mt-3 justify-end">
        <button
          type="button"
          className="m-bt m-sm"
          disabled={decide.isPending}
          onClick={() => answer(false)}
        >
          {t("ide.git.access.refuse")}
        </button>
        <button
          type="button"
          className="m-bt m-go m-sm"
          disabled={decide.isPending}
          onClick={ask.keyName === null ? onSettings : () => answer(true)}
        >
          {t(`ide.git.access.${ask.keyName === null ? "settings" : "allow"}`)}
        </button>
      </div>
    </div>
  );
}

/** Git in the project asks for its key: a person allows it once or refuses (D-154). */
export function GitAccess({
  workspaceId,
  project,
}: {
  workspaceId: string;
  project: Project;
}) {
  const { asks, decide } = useGitAccess(workspaceId, project);
  const [settings, setSettings] = useState(false);
  const [first, ...others] = asks.toSorted((a, b) =>
    a.askedAt.localeCompare(b.askedAt),
  );
  if (settings)
    return (
      <ProjectSettingsDialog
        workspaceId={workspaceId}
        project={project}
        onClose={() => setSettings(false)}
      />
    );
  return first ? (
    <Ask
      key={first.askId}
      ask={first}
      more={others.length}
      decide={decide}
      onSettings={() => setSettings(true)}
    />
  ) : null;
}
