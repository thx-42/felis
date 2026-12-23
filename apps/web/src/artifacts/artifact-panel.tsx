import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Dither } from "../kit/bits.tsx";
import { hueFor } from "../kit/hash-hue.ts";
import { skin } from "../kit/hue.ts";
import { Button } from "../ui/button.tsx";
import { AppFrame } from "./app-body.tsx";
import { ArtifactConversation } from "./artifact-conversation.tsx";
import { DeleteDialog, RenameDialog } from "./artifact-dialogs.tsx";
import { ArtifactPreview } from "./artifact-preview.tsx";
import { ArtifactWindow } from "./artifact-window.tsx";
import type { PageProblem } from "./bridge-host.ts";
import { CodeView } from "./code-view.tsx";
import { DataPanel } from "./data-panel.tsx";
import { HeaderSlot } from "./header-slot.tsx";
import {
  type ChatToggle,
  type Dialog,
  Header,
  type PanelTab,
} from "./panel-header.tsx";
import { ProblemsBar, usePageProblems } from "./problems-bar.tsx";
import {
  type ArtifactView,
  type Previewable,
  useArtifact,
  useRestoreArtifact,
} from "./queries.ts";
import { SayBar } from "./say-bar.tsx";
import { SharePanel, SharePopover } from "./share-popover.tsx";
import { VersionFrise } from "./version-frise.tsx";

function OlderNote({ view }: { view: ArtifactView }) {
  const { t } = useTranslation("artifacts");
  const restore = useRestoreArtifact(view.artifact.id);
  if (view.version === view.artifact.version) return null;
  return (
    <div className="m-mk-ver" role="status">
      <div className="m-flx">
        <span>{t("panel.olderNote", { version: view.version })}</span>
        <Button
          variant="secondary"
          size="sm"
          disabled={restore.isPending}
          onClick={() => restore.mutate(view.version)}
        >
          {t("panel.restore")}
        </Button>
      </div>
    </div>
  );
}

/** A version being looked at instead of the latest, and what broke in it. */
function Notices({
  view,
  problems,
}: {
  view: ArtifactView;
  problems: PageProblem[];
}) {
  return (
    <>
      <OlderNote view={view} />
      <ProblemsBar
        key={`${view.artifact.id}:${view.version}`}
        artifactId={view.artifact.id}
        version={view.version}
        problems={problems}
      />
    </>
  );
}

/** What an app tab shows: its preview, its code or who may open it. */
function AppTab({
  view,
  tab,
  onProblem,
  problems,
}: {
  view: ArtifactView;
  tab: PanelTab;
  onProblem: (problem: PageProblem) => void;
  problems: PageProblem[];
}) {
  const { t } = useTranslation("artifacts");
  return (
    <div className="m-apw">
      <Notices view={view} problems={problems} />
      {tab === "preview" ? (
        <AppFrame view={view} onProblem={onProblem} />
      ) : null}
      {tab === "code" ? (
        <div className="m-apd m-codeview">
          <CodeView id={view.artifact.id} version={view.version} />
        </div>
      ) : null}
      {tab === "data" ? (
        <div className="m-apd">
          <DataPanel artifactId={view.artifact.id} />
        </div>
      ) : null}
      {tab === "access" ? (
        <div className="m-apd">
          <h3 className="m-sub">{t("panel.access")}</h3>
          <SharePanel artifact={view.artifact} />
        </div>
      ) : null}
    </div>
  );
}

/** The design on its canvas, with the notices above it. */
function DesignBody({
  view,
  onProblem,
  problems,
}: {
  view: ArtifactView;
  onProblem: (problem: PageProblem) => void;
  problems: PageProblem[];
}) {
  const preview: Previewable = view;
  return (
    <>
      <Notices view={view} problems={problems} />
      <div className="m-mkbody">
        <ArtifactPreview
          view={preview}
          signedIn
          onProblem={onProblem}
          {...(view.version === view.artifact.version && {
            editVersion: view.version,
          })}
        />
      </div>
    </>
  );
}

function ContentDialogs({
  artifact,
  dialog,
  onClose,
  onDeleted,
}: {
  artifact: ArtifactView["artifact"];
  dialog: Dialog;
  onClose: () => void;
  onDeleted: () => void;
}) {
  if (dialog === "rename") {
    return <RenameDialog artifact={artifact} onClose={onClose} />;
  }
  if (dialog === "delete") {
    return (
      <DeleteDialog
        artifact={artifact}
        onClose={onClose}
        onDeleted={onDeleted}
      />
    );
  }
  return null;
}

function useContentState(initialVersion: number | undefined) {
  const [version, setVersion] = useState<number | undefined>(initialVersion);
  const [tab, setTab] = useState<PanelTab>("preview");
  const [sharing, setSharing] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [slotEnd, setSlotEnd] = useState<HTMLElement | null>(null);
  return {
    version,
    setVersion,
    tab,
    setTab,
    sharing,
    toggleSharing: () => setSharing((open) => !open),
    closeSharing: () => setSharing(false),
    dialog,
    setDialog,
    closeDialog: () => setDialog(null),
    slot,
    setSlot,
    slotEnd,
    setSlotEnd,
  };
}

/**
 * An artifact's preview or its code, at any version, shared from here: in a
 * window over the app, or on the page where it is made.
 */
export function ArtifactContent({
  artifactId,
  initialVersion,
  full,
  onFull,
  onClose,
  onBack,
  onDeleted,
  chat,
  say,
}: {
  artifactId: string;
  /** The version to open on, when a link led to one. */
  initialVersion?: number | undefined;
  full: boolean;
  onFull: () => void;
  /** None where there is nothing under it to go back to. */
  onClose?: () => void;
  /** Where one goes back to the gallery, in the studio's own bar. */
  onBack?: (() => void) | undefined;
  onDeleted: () => void;
  /** Where the conversation stands beside it and may be folded away. */
  chat?: ChatToggle;
  /** Who makes it, and the way to the conversation when it is out of sight. */
  say?: { name: string; onTalk: () => void };
}) {
  const { t } = useTranslation("artifacts");
  const state = useContentState(initialVersion);
  const query = useArtifact(artifactId, state.version);
  const view = query.data;
  const [problems, onProblem] = usePageProblems(view?.contentUrl);
  if (view === undefined) {
    return (
      <p className="m-hint2 p-4">
        {query.error ? t("panel.notFound") : t("panel.loading")}
      </p>
    );
  }
  const { artifact } = view;
  return (
    <section
      className="m-mkart m-scr m-stu m-pro"
      style={skin({ h: hueFor(artifact.id) })}
    >
      <div className="m-sky">
        <Dither />
      </div>
      <Header
        view={view}
        tab={state.tab}
        onTab={state.setTab}
        onShare={state.toggleSharing}
        onDialog={state.setDialog}
        full={full}
        onFull={onFull}
        onBack={onBack}
        onClose={onClose}
        onSlot={state.setSlot}
        onSlotEnd={state.setSlotEnd}
        chat={chat}
      />
      {state.sharing ? (
        <SharePopover artifact={artifact} onClose={state.closeSharing} />
      ) : null}
      <HeaderSlot.Provider value={{ main: state.slot, end: state.slotEnd }}>
        {artifact.kind === "design" ? (
          <DesignBody view={view} onProblem={onProblem} problems={problems} />
        ) : (
          <AppTab
            view={view}
            tab={state.tab}
            onProblem={onProblem}
            problems={problems}
          />
        )}
      </HeaderSlot.Provider>
      <VersionFrise view={view} onVersion={state.setVersion}>
        {say === undefined ? null : (
          <SayBar
            name={say.name}
            onTalk={say.onTalk}
            unfold={chat?.open === false ? chat.onToggle : undefined}
          />
        )}
      </VersionFrise>
      <ContentDialogs
        artifact={artifact}
        dialog={state.dialog}
        onClose={state.closeDialog}
        onDeleted={onDeleted}
      />
    </section>
  );
}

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
