import type {
  ArtifactSummary,
  MakingThread,
  SidebarMember,
  ThreadState,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Navigate, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { useSidebar } from "../app-views/queries.ts";
import { Conversation } from "../chat/conversation.tsx";
import { Dither } from "../kit/bits.tsx";
import { hueFor } from "../kit/hash-hue.ts";
import { skin } from "../kit/hue.ts";
import { apiVoid } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { ArtifactContent } from "./artifact-content.tsx";
import { ArtifactConversation } from "./artifact-conversation.tsx";
import { SideBySide } from "./making-layout.tsx";
import { useArtifacts } from "./queries.ts";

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
  threadId,
  onGiveUp,
}: {
  state: ThreadState | undefined;
  agent: string;
  threadId: string;
  onGiveUp: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const status = state?.runs.at(-1)?.status;
  const stands =
    status === "running" || status === "waiting" ? status : "stopped";
  return (
    <section
      aria-label={t("making.label")}
      style={skin({ h: hueFor(threadId) })}
      className="m-sce m-stu relative grid place-items-center overflow-hidden p-[21px]"
    >
      <div className="m-sky">
        <Dither />
      </div>
      {state === undefined ? null : (
        <div className="m-mid2 grid max-w-sm justify-items-center gap-[13px] text-center">
          <p
            role="status"
            className={cn("m-gob", stands === "running" && "animate-pulse")}
          >
            {t(`making.${stands}.title`, { name: agent })}
          </p>
          <p className="m-gmt">{t(`making.${stands}.hint`, { name: agent })}</p>
          {stands === "running" ? null : (
            <button type="button" className="m-bt m-sm" onClick={onGiveUp}>
              {t("making.giveUp")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** The page's conversation, unless another artifact brings its own (D-245). */
function Column({
  other,
  workspaceId,
  onNewSession,
  children,
}: {
  other: ArtifactSummary | undefined;
  workspaceId: string;
  onNewSession: () => Promise<void>;
  children: ReactNode;
}) {
  if (other === undefined) return children;
  return (
    <ArtifactConversation
      key={other.id}
      artifactId={other.id}
      workspaceId={workspaceId}
      onNewSession={onNewSession}
    />
  );
}

/** Where one goes from a making page: the list, or the page's own artifact. */
function useWayOut(workspaceId: string, threadId: string) {
  const navigate = useNavigate();
  return {
    leave: () =>
      navigate({ to: "/w/$workspaceId/artifacts", params: { workspaceId } }),
    backToOwn: () =>
      navigate({
        to: "/w/$workspaceId/artifacts/$threadId",
        params: { workspaceId, threadId },
        search: {},
      }),
  };
}

const nameOf = (members: SidebarMember[], id: string | null) =>
  members.find((member) => member.id === id)?.displayName ?? "";

function Making({
  workspaceId,
  making,
  artifact,
  version,
  members,
}: {
  workspaceId: string;
  making: MakingThread;
  artifact: ArtifactSummary | undefined;
  version: number | undefined;
  members: SidebarMember[];
}) {
  const { leave, backToOwn } = useWayOut(workspaceId, making.threadId);
  const [full, setFull] = useState(false);
  const [givingUp, setGivingUp] = useState(false);
  const agent = nameOf(members, making.agentMemberId);
  const title = artifact?.title ?? making.title;
  const other = Boolean(artifact && artifact.chatThreadId !== making.threadId);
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
            conversation={
              <Column
                other={other ? artifact : undefined}
                workspaceId={workspaceId}
                onNewSession={leave}
              >
                {column}
              </Column>
            }
          >
            {(talk) =>
              artifact === undefined ? (
                <NotYet
                  state={state}
                  agent={agent}
                  threadId={making.threadId}
                  onGiveUp={() => setGivingUp(true)}
                />
              ) : (
                <ArtifactContent
                  key={artifact.id}
                  artifactId={artifact.id}
                  initialVersion={version}
                  full={full}
                  onFull={() => setFull((before) => !before)}
                  onBack={leave}
                  chat={{
                    open: !full,
                    onToggle: () => setFull((before) => !before),
                  }}
                  onDeleted={() => void (other ? backToOwn() : leave())}
                  say={{ name: agent, onTalk: talk }}
                />
              )
            }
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
  version,
}: {
  workspaceId: string;
  threadId: string;
  /** Which one, made here or opened from a card; the latest made here by default. */
  shown: string | undefined;
  /** The version opened from a version link, latest otherwise. */
  version: number | undefined;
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
        className={cn(
          "p-[34px] text-sm",
          list.error ? "m-err-text" : "m-hint2",
        )}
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
        artifacts.find((entry) => entry.chatThreadId === threadId) ??
        artifacts.find((entry) => entry.threadId === threadId)
      }
      version={version}
      members={members}
    />
  );
}
