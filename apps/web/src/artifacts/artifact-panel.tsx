import { useState } from "react";
import { ArtifactContent } from "./artifact-content.tsx";
import { ArtifactConversation } from "./artifact-conversation.tsx";
import { ArtifactWindow } from "./artifact-window.tsx";
import { useArtifact } from "./queries.ts";

/** An artifact in a window over the app, its own conversation beside it (D-126, D-245). */
export function ArtifactPanel({
  artifactId,
  initialVersion,
  workspaceId,
  full,
  onFull,
  onClose,
}: {
  artifactId: string;
  initialVersion?: number | undefined;
  workspaceId: string;
  full: boolean;
  onFull: () => void;
  onClose: () => void;
}) {
  const title = useArtifact(artifactId).data?.artifact.title ?? "";
  const [chat, setChat] = useState(true);
  return (
    <ArtifactWindow
      title={title}
      full={full}
      chat={chat}
      conversation={
        <ArtifactConversation
          artifactId={artifactId}
          workspaceId={workspaceId}
          onNewSession={async () => onClose()}
        />
      }
      onClose={onClose}
    >
      <ArtifactContent
        artifactId={artifactId}
        initialVersion={initialVersion}
        full={full}
        onFull={onFull}
        onClose={onClose}
        onDeleted={onClose}
        chat={{ open: chat, onToggle: () => setChat((open) => !open) }}
      />
    </ArtifactWindow>
  );
}
