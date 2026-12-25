import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { Conversation } from "../chat/conversation.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { useArtifact } from "./queries.ts";
import { useArtifactConversation } from "./use-artifact-conversation.ts";

function Note({ children, alert }: { children: string; alert?: boolean }) {
  return (
    <p
      role={alert ? "alert" : undefined}
      className={cn(
        "p-[13px] text-center text-sm",
        alert ? "text-danger" : "t3",
      )}
    >
      {children}
    </p>
  );
}

/**
 * Beside an artifact, its own conversation and no other (D-245): the one it
 * was asked in stays where it is.
 */
export function ArtifactConversation({
  artifactId,
  workspaceId,
  onNewSession,
}: {
  artifactId: string;
  workspaceId: string;
  /** `/new`: an artifact has one conversation, so this leaves it. */
  onNewSession: () => Promise<void>;
}) {
  const { t } = useTranslation("artifacts");
  const found = useArtifactConversation(artifactId);
  const members = useSidebar(workspaceId).data?.members;
  const artifact = useArtifact(artifactId).data?.artifact;
  if (found.error) return <Note alert>{errorText(found.error)}</Note>;
  if (!found.data || !members || !artifact) {
    return <Note>{t("panel.loading")}</Note>;
  }
  const { threadId } = found.data;
  if (threadId === null) return <Note>{t("window.noConversation")}</Note>;
  return (
    <Conversation
      key={threadId}
      headless
      workspaceId={workspaceId}
      threadId={threadId}
      title={artifact.title}
      // The field writes to who made it, not to the page.
      to={
        members.find((member) => member.id === artifact.authorMemberId)
          ?.displayName ?? artifact.title
      }
      members={members}
      onNewSession={onNewSession}
    />
  );
}
