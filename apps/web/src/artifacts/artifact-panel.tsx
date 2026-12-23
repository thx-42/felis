import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { ArtifactConversation } from "./artifact-conversation.tsx";
import { DeleteDialog, RenameDialog } from "./artifact-dialogs.tsx";
import { ArtifactPreview } from "./artifact-preview.tsx";
import { ArtifactWindow } from "./artifact-window.tsx";
import type { PageProblem } from "./bridge-host.ts";
import { CodeView } from "./code-view.tsx";
import { HeaderSlot } from "./header-slot.tsx";
import { type ChatToggle, type Dialog, Header } from "./panel-header.tsx";
import { ProblemsBar, usePageProblems } from "./problems-bar.tsx";
import {
  type ArtifactView,
  useArtifact,
  useRestoreArtifact,
} from "./queries.ts";
import { SharePopover } from "./share-popover.tsx";

function PanelBody({
  view,
  tab,
  onProblem,
}: {
  view: ArtifactView;
  tab: "preview" | "code";
  onProblem: (problem: PageProblem) => void;
}) {
  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col",
        // A design keeps its whole canvas; the rest sits in a frame.
        (tab === "code" || view.artifact.kind !== "design") &&
          "mx-5 mt-4 mb-5 overflow-hidden rounded-md border border-line bg-bg",
      )}
    >
      {tab === "code" ? (
        <CodeView id={view.artifact.id} version={view.version} />
      ) : (
        <ArtifactPreview
          view={view}
          signedIn
          onProblem={onProblem}
          {...(view.version === view.artifact.version && {
            editVersion: view.version,
          })}
        />
      )}
    </div>
  );
}

function OlderNote({ view }: { view: ArtifactView }) {
  const { t } = useTranslation("artifacts");
  const restore = useRestoreArtifact(view.artifact.id);
  if (view.version === view.artifact.version) return null;
  return (
    <div className="mx-5 mt-4 flex flex-wrap items-center gap-2 rounded-md border border-line bg-raised px-3 py-2 text-sm">
      <span className="mr-auto">
        {t("panel.olderNote", { version: view.version })}
      </span>
      <Button
        variant="secondary"
        size="sm"
        disabled={restore.isPending}
        onClick={() => restore.mutate(view.version)}
      >
        {t("panel.restore")}
      </Button>
    </div>
  );
}

/**
 * An artifact's preview or its code, at any version, shared from here: in a
 * window over the app, or on the page where it is made.
 */
export function ArtifactContent({
  artifactId,
  full,
  onFull,
  onClose,
  onDeleted,
  chat,
}: {
  artifactId: string;
  full: boolean;
  onFull: () => void;
  /** Where the conversation stands beside it and may be folded away. */
  chat?: ChatToggle;
  /** None where there is nothing under it to go back to. */
  onClose?: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const [version, setVersion] = useState<number | undefined>(undefined);
  const [tab, setTab] = useState<"preview" | "code">("preview");
  const [sharing, setSharing] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [slotEnd, setSlotEnd] = useState<HTMLElement | null>(null);
  const query = useArtifact(artifactId, version);
  const view = query.data;
  const [problems, onProblem] = usePageProblems(view?.contentUrl);
  if (view === undefined) {
    return (
      <p className="t3 p-4 text-sm">
        {query.error ? t("panel.notFound") : t("panel.loading")}
      </p>
    );
  }
  const { artifact } = view;
  const closeDialog = () => setDialog(null);
  return (
    <section className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-panel">
      <Header
        view={view}
        tab={tab}
        onTab={setTab}
        onVersion={setVersion}
        onShare={() => setSharing((open) => !open)}
        onDialog={setDialog}
        full={full}
        onFull={onFull}
        onClose={onClose}
        onSlot={setSlot}
        onSlotEnd={setSlotEnd}
        chat={chat}
      />
      {sharing ? (
        <SharePopover artifact={artifact} onClose={() => setSharing(false)} />
      ) : null}
      <OlderNote view={view} />
      <ProblemsBar
        key={`${artifact.id}:${view.version}`}
        artifactId={artifact.id}
        version={view.version}
        problems={problems}
      />
      <HeaderSlot.Provider value={{ main: slot, end: slotEnd }}>
        <PanelBody view={view} tab={tab} onProblem={onProblem} />
      </HeaderSlot.Provider>
      {dialog === "rename" ? (
        <RenameDialog artifact={artifact} onClose={closeDialog} />
      ) : null}
      {dialog === "delete" ? (
        <DeleteDialog
          artifact={artifact}
          onClose={closeDialog}
          onDeleted={onDeleted}
        />
      ) : null}
    </section>
  );
}

/** An artifact in a window over the app, its own conversation beside it (D-126, D-245). */
export function ArtifactPanel({
  artifactId,
  workspaceId,
  full,
  onFull,
  onClose,
}: {
  artifactId: string;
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
        full={full}
        onFull={onFull}
        onClose={onClose}
        onDeleted={onClose}
        chat={{ open: chat, onToggle: () => setChat((open) => !open) }}
      />
    </ArtifactWindow>
  );
}
