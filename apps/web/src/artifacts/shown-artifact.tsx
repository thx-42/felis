import { useState } from "react";
import { ArtifactPanel } from "./artifact-panel.tsx";

/** An artifact opened over the gallery, from a link outside Créations. */
export function ShownArtifact({
  workspaceId,
  artifactId,
  onClose,
}: {
  workspaceId: string;
  artifactId: string;
  onClose: () => void;
}) {
  const [full, setFull] = useState(false);
  return (
    <ArtifactPanel
      key={artifactId}
      artifactId={artifactId}
      workspaceId={workspaceId}
      full={full}
      onFull={() => setFull((open) => !open)}
      onClose={onClose}
    />
  );
}
