import type {
  GatewayConnection,
  GatewayOverview,
  UpdateGatewayConnection,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsPane } from "../../manage/frame.tsx";
import { Switch } from "../../manage/parts.tsx";
import type { People } from "../../manage/queries.ts";
import { Button } from "../../ui/button.tsx";
import { LineIcon } from "../../ui/line-icon.tsx";
import { errorText } from "../errors.ts";
import {
  useDeleteGatewayConnection,
  useUnlinkGatewayMember,
  useUpdateGatewayConnection,
} from "./api.ts";
import {
  AgentBetaNote,
  GroupPolicyField,
  IdentityFields,
} from "./detail-fields.tsx";
import { DetailPanels } from "./detail-panels.tsx";
import { WhoCanTalk } from "./detail-people.tsx";
import { ProgressFields } from "./detail-progress.tsx";
import { glyphs } from "./glyphs.ts";
import {
  agentsOf,
  humansOf,
  lastErrorText,
  needsDiskAccess,
  ownerNameOf,
  statusLabel,
} from "./helpers.ts";
import { NetworkBadge } from "./network-badge.tsx";

function DownBanner({
  connection,
  onReconnect,
}: {
  connection: GatewayConnection;
  onReconnect: () => void;
}) {
  const { t } = useTranslation("gateway");
  const diskAccess = needsDiskAccess(connection);
  return (
    <div className="flex flex-wrap items-center gap-3.5 rounded-2xl border border-warn/40 bg-warn/5 px-4 py-3.5">
      <LineIcon d={glyphs.warn} className="size-5 flex-none text-warn" />
      <span className="flex min-w-[200px] flex-1 flex-col">
        <strong className="font-semibold">
          {lastErrorText(connection) ?? t("detail.downTitle")}
        </strong>
        <span className="text-[13px] text-ink-2">
          {diskAccess
            ? t("errors.imessageDiskAccessHint")
            : t("detail.downHint")}
        </span>
      </span>
      {diskAccess ? null : (
        <Button size="sm" variant="secondary" onClick={onReconnect}>
          {t("status.reconnect")}
        </Button>
      )}
    </div>
  );
}

function HeaderActions({
  connection,
  toggling,
  onToggle,
}: {
  connection: GatewayConnection;
  toggling: boolean;
  onToggle: (active: boolean) => void;
}) {
  const { t } = useTranslation("gateway");
  return (
    <>
      <span className="chip">{statusLabel(connection.status)}</span>
      <div className="ml-1 flex min-h-8 items-center gap-2.5 px-1">
        <span className="text-[13px] text-ink-2">{t("detail.active")}</span>
        <Switch
          label={t("detail.pauseTitle")}
          on={!connection.paused}
          disabled={toggling}
          onChange={onToggle}
        />
      </div>
    </>
  );
}

type EditorArgs = {
  workspaceId: string;
  connection: GatewayConnection;
  people: People;
  onDeleted: () => void;
};

function useConnectionEditor({
  workspaceId,
  connection,
  people,
  onDeleted,
}: EditorArgs) {
  const agents = agentsOf(people);
  const humans = humansOf(people);
  const initialAgent = connection.agentMemberId ?? agents[0]?.id ?? "";
  const [name, setName] = useState(connection.name);
  const [agentId, setAgentId] = useState(initialAgent);
  const [saved, setSaved] = useState(false);
  const save = useUpdateGatewayConnection(workspaceId);
  const live = useUpdateGatewayConnection(workspaceId);
  const remove = useDeleteGatewayConnection(workspaceId);
  const unlink = useUnlinkGatewayMember(workspaceId);
  const trimmed = name.trim();
  const nameChanged = trimmed !== connection.name && trimmed !== "";
  const agentChanged = agentId !== "" && agentId !== initialAgent;
  const dirty = nameChanged || agentChanged;
  const failure = save.error ?? live.error ?? remove.error ?? unlink.error;

  function onSave() {
    const input: UpdateGatewayConnection = {};
    if (nameChanged) input.name = trimmed;
    if (agentChanged) input.agentMemberId = agentId;
    if (Object.keys(input).length === 0) return;
    save.mutate(
      { id: connection.id, input },
      { onSuccess: () => setSaved(true) },
    );
  }

  return {
    agents,
    humans,
    initialAgent,
    name,
    setName: (value: string) => {
      setName(value);
      setSaved(false);
    },
    agentId,
    setAgentId: (value: string) => {
      setAgentId(value);
      setSaved(false);
    },
    dirty,
    saved,
    failure,
    saving: save.isPending,
    live,
    remove,
    unlink,
    onSave,
    onDeleted,
  };
}

function ConnectionColumns({
  workspaceId,
  connection,
  overview,
  people,
  editor,
  onPair,
  onReconnect,
}: {
  workspaceId: string;
  connection: GatewayConnection;
  overview: GatewayOverview;
  people: People;
  editor: ReturnType<typeof useConnectionEditor>;
  onPair: () => void;
  onReconnect: () => void;
}) {
  return (
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-5">
        <IdentityFields
          connection={connection}
          agents={editor.agents}
          name={editor.name}
          setName={editor.setName}
          agentId={editor.agentId}
          setAgentId={editor.setAgentId}
          dirty={editor.dirty}
          saved={editor.saved}
          saving={editor.saving}
          onSave={editor.onSave}
        />
        <ProgressFields workspaceId={workspaceId} connection={connection} />
        {connection.mode === "agent" ? (
          <AgentBetaNote
            owner={
              people.nameOf(connection.ownerMemberId) || ownerNameOf(people)
            }
          />
        ) : (
          <>
            <GroupPolicyField
              value={connection.groupPolicy}
              disabled={editor.live.isPending}
              onChange={(groupPolicy) =>
                editor.live.mutate({
                  id: connection.id,
                  input: { groupPolicy },
                })
              }
            />
            <WhoCanTalk
              connection={connection}
              overview={overview}
              humans={editor.humans}
              unlinking={editor.unlink.isPending}
              onPair={onPair}
              onUnlink={(memberId) =>
                editor.unlink.mutate({ connectionId: connection.id, memberId })
              }
            />
          </>
        )}
      </div>
      <DetailPanels
        connection={connection}
        deleting={editor.remove.isPending}
        onReplace={onReconnect}
        onDelete={() =>
          editor.remove.mutate(connection.id, { onSuccess: editor.onDeleted })
        }
      />
    </div>
  );
}

/** One connection: its name, answering agent, groups, people and capabilities. */
export function ConnectionDetail({
  workspaceId,
  connection,
  overview,
  people,
  onBack,
  onReconnect,
  onPair,
  onDeleted,
}: {
  workspaceId: string;
  connection: GatewayConnection;
  overview: GatewayOverview;
  people: People;
  onBack: () => void;
  onReconnect: () => void;
  onPair: () => void;
  onDeleted: () => void;
}) {
  const editor = useConnectionEditor({
    workspaceId,
    connection,
    people,
    onDeleted,
  });
  return (
    <SettingsPane
      title={connection.name}
      onBack={onBack}
      badge={<NetworkBadge network={connection.network} size={36} />}
      actions={
        <HeaderActions
          connection={connection}
          toggling={editor.live.isPending}
          onToggle={(active) =>
            editor.live.mutate({
              id: connection.id,
              input: { paused: !active },
            })
          }
        />
      }
    >
      {connection.status === "error" ? (
        <DownBanner connection={connection} onReconnect={onReconnect} />
      ) : null}
      {editor.failure ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(editor.failure)}
        </p>
      ) : null}
      <ConnectionColumns
        workspaceId={workspaceId}
        connection={connection}
        overview={overview}
        people={people}
        editor={editor}
        onPair={onPair}
        onReconnect={onReconnect}
      />
    </SettingsPane>
  );
}
