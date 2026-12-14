import type {
  ArtifactSummary,
  MakingThread,
  SidebarMember,
  ThreadState,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { useSidebar } from "../app-views/queries.ts";
import { Conversation } from "../chat/conversation.tsx";
import { apiVoid } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { ArtifactContent } from "./artifact-panel.tsx";
import { useArtifacts } from "./queries.ts";

function Back({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("artifacts");
  return (
    <Link
      to="/w/$workspaceId/artifacts"
      params={{ workspaceId }}
      aria-label={t("making.back")}
      title={t("making.back")}
      className="icon-btn flex-none"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth={1.7}
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M15 6l-6 6 6 6"
        />
      </svg>
    </Link>
  );
}

function GiveUpDialog({
  threadId,
  onClose,
  onDone,
}: {
  threadId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const client = useQueryClient();
  const remove = useMutation({
    mutationFn: () => apiVoid(`/api/threads/${encodeURIComponent(threadId)}`),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["artifacts"] });
      onDone();
    },
  });
  return (
    <FormDialog
      danger
      title={t("making.giveUp")}
      submitLabel={t("making.giveUp")}
      state={remove}
      onSubmit={() => remove.mutate()}
      onClose={onClose}
    >
      <p className="text-sm">{t("making.giveUpConfirm")}</p>
    </FormDialog>
  );
}

/** In the artifact's place until its first version: where the agent stands. */
function NotYet({
  state,
  agent,
  onGiveUp,
}: {
  state: ThreadState | undefined;
  agent: string;
  onGiveUp: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const status = state?.runs.at(-1)?.status;
  const stands =
    status === "running" || status === "waiting" ? status : "stopped";
  return (
    <section
      aria-label={t("making.label")}
      className="relative grid min-h-0 min-w-0 flex-1 place-items-center overflow-hidden bg-panel p-6"
    >
      <span className="fade fade-down o-15" aria-hidden="true" />
      {state === undefined ? null : (
        <div className="relative grid max-w-sm justify-items-center gap-3 text-center">
          <p
            role="status"
            className={cn("h2", stands === "running" && "animate-pulse")}
          >
            {t(`making.${stands}.title`, { name: agent })}
          </p>
          <p className="t2 text-sm">
            {t(`making.${stands}.hint`, { name: agent })}
          </p>
          {stands === "running" ? null : (
            <Button variant="ghost" size="sm" onClick={onGiveUp}>
              {t("making.giveUp")}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

/** The conversation beside the artifact; on a phone, one at a time. */
function SideBySide({
  workspaceId,
  title,
  agent,
  full,
  made,
  conversation,
  children,
}: {
  workspaceId: string;
  title: string;
  agent: string;
  full: boolean;
  made: boolean;
  conversation: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation("artifacts");
  const [chosen, setChosen] = useState<"conversation" | "preview">();
  // Once made, it is what one came for.
  const tab = chosen ?? (made ? "preview" : "conversation");
  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <div className="flex flex-none items-center gap-2 border-b border-line px-3 py-2 lg:hidden">
        <Back workspaceId={workspaceId} />
        <div className="seg">
          {(["conversation", "preview"] as const).map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={tab === name}
              onClick={() => setChosen(name)}
              className={cn(tab === name && "on")}
            >
              {t(`making.tabs.${name}`)}
            </button>
          ))}
        </div>
      </div>
      <div
        className={cn(
          "flex min-h-0 flex-col lg:w-[380px] lg:flex-none lg:border-r lg:border-line",
          tab === "conversation" ? "max-lg:flex-1" : "max-lg:hidden",
          full && "lg:hidden",
        )}
      >
        <header className="flex h-14 flex-none items-center gap-2 border-b border-line px-3 max-lg:hidden">
          <Back workspaceId={workspaceId} />
          <h1 className="min-w-0 truncate text-sm font-semibold">{title}</h1>
          <p className="t3 ml-auto flex-none text-[13px]">{agent}</p>
        </header>
        {conversation}
      </div>
      <div
        className={cn(
          "flex min-h-0 min-w-0 flex-1",
          tab === "preview" ? "" : "max-lg:hidden",
        )}
      >
        {children}
      </div>
    </div>
  );
}

function Making({
  workspaceId,
  making,
  artifact,
  members,
}: {
  workspaceId: string;
  making: MakingThread;
  artifact: ArtifactSummary | undefined;
  members: SidebarMember[];
}) {
  const navigate = useNavigate();
  const [full, setFull] = useState(false);
  const [givingUp, setGivingUp] = useState(false);
  const agent =
    members.find((member) => member.id === making.agentMemberId)?.displayName ??
    "";
  const title = artifact?.title ?? making.title;
  const leave = () =>
    navigate({ to: "/w/$workspaceId/artifacts", params: { workspaceId } });
  // Made elsewhere, and only opened here from a card.
  const own = artifact?.threadId === making.threadId;
  const backToOwn = () =>
    navigate({
      to: "/w/$workspaceId/artifacts/$threadId",
      params: { workspaceId, threadId: making.threadId },
      search: {},
    });
  return (
    <>
      <Conversation
        headless
        workspaceId={workspaceId}
        threadId={making.threadId}
        title={title}
        to={agent}
        members={members}
        onNewSession={leave}
        around={(column, state) => (
          <SideBySide
            workspaceId={workspaceId}
            title={title}
            agent={agent}
            full={full && artifact !== undefined}
            made={artifact !== undefined}
            conversation={column}
          >
            {artifact === undefined ? (
              <NotYet
                state={state}
                agent={agent}
                onGiveUp={() => setGivingUp(true)}
              />
            ) : (
              <ArtifactContent
                key={artifact.id}
                artifactId={artifact.id}
                full={full}
                onFull={() => setFull((before) => !before)}
                onDeleted={() => void (own ? leave() : backToOwn())}
              />
            )}
          </SideBySide>
        )}
      />
      {givingUp ? (
        <GiveUpDialog
          threadId={making.threadId}
          onClose={() => setGivingUp(false)}
          onDone={() => void leave()}
        />
      ) : null}
    </>
  );
}

/**
 * Where an artifact is made from the page of artifacts (D-241): the agent on
 * one side, what it makes on the other, from the request to every later change.
 */
export function MakingPage({
  workspaceId,
  threadId,
  shown,
}: {
  workspaceId: string;
  threadId: string;
  /** Which one, made here or opened from a card; the latest made here by default. */
  shown: string | undefined;
}) {
  const { t } = useTranslation("artifacts");
  const list = useArtifacts(workspaceId, { fresh: true });
  const members = useSidebar(workspaceId).data?.members;
  const making = list.data?.making.find((entry) => entry.threadId === threadId);
  const artifacts = list.data?.artifacts ?? [];
  // Deleted, here or in another tab: back to what is left.
  if (list.isSuccess && !list.isFetching && making === undefined) {
    return (
      <Navigate
        to="/w/$workspaceId/artifacts"
        params={{ workspaceId }}
        replace
      />
    );
  }
  if (making === undefined || members === undefined) {
    return (
      <p
        role={list.error ? "alert" : undefined}
        className={cn("p-7 text-sm", list.error ? "text-danger" : "t3")}
      >
        {list.error ? errorText(list.error) : t("panel.loading")}
      </p>
    );
  }
  return (
    <Making
      workspaceId={workspaceId}
      making={making}
      artifact={
        artifacts.find((entry) => entry.id === shown) ??
        artifacts.find((entry) => entry.threadId === threadId)
      }
      members={members}
    />
  );
}
