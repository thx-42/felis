import type { ListedArtifact, MakingThread } from "@felis/shared";
import { TemplatesSheet } from "./artifact-templates.tsx";
import { CreateArtifact } from "./create-artifact.tsx";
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
  create: { key: number; text: string } | undefined;
  onCreate: (create: { key: number; text: string } | undefined) => void;
  onIdea: (text: string) => void;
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
          onIdea={props.onIdea}
        />
      ) : null}
      {props.create ? (
        <CreateArtifact
          key={props.create.key}
          workspaceId={workspaceId}
          initialText={props.create.text}
          onClose={() => props.onCreate(undefined)}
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
