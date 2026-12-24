import type { ListedArtifact, MakingThread } from "@felis/shared";
import { TemplatesSheet } from "./artifact-templates.tsx";
import { GalleryVersions } from "./gallery-versions.tsx";
import { ShownArtifact } from "./shown-artifact.tsx";

/** The dialogs and the artifact shown over the gallery. */
export function GalleryLayers(props: {
  workspaceId: string;
  artifacts: ListedArtifact[];
  making: MakingThread[];
  versions: boolean;
  onVersions: (versions: boolean) => void;
  templates: boolean;
  onTemplates: (templates: boolean) => void;
  artifact: string | undefined;
  onCloseArtifact: (() => void) | undefined;
}) {
  const { workspaceId, artifacts, making, artifact } = props;
  return (
    <>
      {props.versions ? (
        <GalleryVersions
          workspaceId={workspaceId}
          artifacts={artifacts}
          making={making}
          onClose={() => props.onVersions(false)}
        />
      ) : null}
      {props.templates ? (
        <TemplatesSheet
          workspaceId={workspaceId}
          onClose={() => props.onTemplates(false)}
        />
      ) : null}
      {artifact ? (
        <ShownArtifact
          workspaceId={workspaceId}
          artifactId={artifact}
          onClose={() => props.onCloseArtifact?.()}
        />
      ) : null}
    </>
  );
}
