import type { GatewayConnection, GatewayOverview } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pill } from "../../kit/bits.tsx";
import { Switch } from "../../kit/controls.tsx";
import { Icon } from "../../kit/icon.tsx";
import { SettingsPane } from "../../manage/frame.tsx";
import type { People } from "../../manage/queries.ts";
import { Button } from "../../ui/button.tsx";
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
    <div className="m-pan m-flx">
      <span className="text-warn">
        <Icon name="info" />
      </span>
      <span className="m-gr">
        <h3>{lastErrorText(connection) ?? t("detail.downTitle")}</h3>
        <p>
          {diskAccess
            ? t("errors.imessageDiskAccessHint")
            : t("detail.downHint")}
        </p>
      </span>
      {diskAccess ? null : (
        <Button size="sm" onClick={onReconnect}>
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
      <Pill tone={connection.status === "connected" ? "good" : "plain"}>
        {statusLabel(connection.status)}
      </Pill>
      <Switch
        label={t("detail.pauseTitle")}
        checked={!connection.paused}
        disabled={toggling}
        onChange={onToggle}
      />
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
  const [agentId, setAgentId] = useState(initialAgent);
  const [saved, setSaved] = useState(false);
  const save = useUpdateGatewayConnection(workspaceId);
  const live = useUpdateGatewayConnection(workspaceId);
  const remove = useDeleteGatewayConnection(workspaceId);
  const unlink = useUnlinkGatewayMember(workspaceId);
  const dirty = agentId !== "" && agentId !== initialAgent;
  const failure = save.error ?? live.error ?? remove.error ?? unlink.error;

  function onSave() {
    if (!dirty) return;
    const input = { agentMemberId: agentId };
    save.mutate(
      { id: connection.id, input },
      { onSuccess: () => setSaved(true) },
    );
  }

  return {
    agents,
    humans,
    initialAgent,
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
    <>
      <IdentityFields
        agents={editor.agents}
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
          owner={people.nameOf(connection.ownerMemberId) || ownerNameOf(people)}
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
      <DetailPanels
        connection={connection}
        deleting={editor.remove.isPending}
        onReplace={onReconnect}
        onDelete={() =>
          editor.remove.mutate(connection.id, { onSuccess: editor.onDeleted })
        }
      />
    </>
  );
}

/** One connection: its answering agent, groups, people and capabilities. */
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
  const { t } = useTranslation("settings");
  const editor = useConnectionEditor({
    workspaceId,
    connection,
    people,
    onDeleted,
  });
  return (
    <SettingsPane
      title={connection.name}
      back={t("menu.gateway.name")}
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
        <p role="alert" className="m-err">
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
