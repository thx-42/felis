import type {
  AgentSummary,
  Dm,
  SidebarMember,
  SidebarRoom,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type AgentTab, visibleAgentTabs } from "../agents/agent-tabs.tsx";
import { DiscardButton } from "../birth/discard-button.tsx";
import { useComputer } from "../computer/queries.ts";
import { DevtoolsLine } from "../devtools/devtools-line.tsx";
import { Dither } from "../kit/bits.tsx";
import { hueFor } from "../kit/hash-hue.ts";
import { skin } from "../kit/hue.ts";
import { Icon, type IconName } from "../kit/icon.tsx";
import { RowButton } from "../kit/row.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { RoomSettingsSheet } from "../manage/room-sheet.tsx";
import { ModelLabel } from "../models/model-label.tsx";
import { useAgentStatuses } from "../presence/queries.ts";
import { useStatusLabel } from "../presence/status-dot.tsx";
import { openFinder } from "../sessions/side-view.ts";
import { useSummaryAction } from "../sessions/summary-action.ts";
import { errorText } from "../settings/errors.ts";
import { Face } from "../shell/faces.tsx";
import { setMainAgentId } from "../shell/main-agent.ts";
import { useMainAgent } from "../shell/use-main-agent.ts";
import { newThread, temporaryThread, useEnterThread } from "./branch-api.ts";
import { MembersList } from "./members-list.tsx";
import { setMuted } from "./room-api.ts";
import { RoomTile } from "./room-row.tsx";

type Place = {
  workspaceId: string;
  threadId: string;
  /** The conversation on screen, and how many there are. */
  title: string;
  count: number;
  /** Opening another one or summing it up: not where one only reads. */
  writes: boolean;
  onCall: (() => void) | undefined;
  onClose: () => void;
};

function Hero({
  hue,
  face,
  name,
  children,
}: {
  hue: number;
  face: ReactNode;
  name: string;
  children: ReactNode;
}) {
  return (
    <>
      <Dither className="m-top" style={skin({ h: hue })} />
      <div className="m-hero">
        {face}
        <h1>{name}</h1>
        {children}
      </div>
    </>
  );
}

/** The shortcuts under the name: a call, the screen, the files, the silence. */
function Quick({
  workspaceId,
  channelId,
  muted,
  onCall,
  onScreen,
}: {
  workspaceId: string;
  channelId: string | undefined;
  muted: boolean;
  onCall: (() => void) | undefined;
  onScreen: (() => void) | undefined;
}) {
  const { t } = useTranslation("chat");
  const client = useQueryClient();
  const mute = useMutation({
    mutationFn: async () => {
      if (channelId !== undefined) await setMuted(channelId, !muted);
    },
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ["dms"] }),
        client.invalidateQueries({ queryKey: ["sidebar", workspaceId] }),
      ]),
  });
  const button = (icon: IconName, label: string, onClick: () => void) => (
    <button type="button" onClick={onClick}>
      <Icon name={icon} />
      {label}
    </button>
  );
  return (
    <>
      <div className="m-quick">
        {onCall ? button("phone", t("call.start"), onCall) : null}
        {onScreen ? button("screen", t("info.screen"), onScreen) : null}
        <Link to="/w/$workspaceId/library" params={{ workspaceId }}>
          <Icon name="file" />
          {t("info.files")}
        </Link>
        {channelId === undefined
          ? null
          : button("bell", t(muted ? "info.unmute" : "info.mute"), () =>
              mute.mutate(),
            )}
      </div>
      {mute.error ? (
        <p role="alert" className="m-err">
          {errorText(mute.error)}
        </p>
      ) : null}
    </>
  );
}

function Conversations({ title, count, onClose }: Place) {
  const { t } = useTranslation("chat");
  return (
    <div className="m-box">
      <RowButton
        title={t("info.conversations")}
        text={title}
        aside={<span className="m-val">{count}</span>}
        onClick={() => {
          onClose();
          openFinder();
        }}
      />
    </div>
  );
}

/** What can be done with the conversation itself. */
function Actions({ workspaceId, threadId, writes, onClose }: Place) {
  const { t } = useTranslation("chat");
  const summarize = useSummaryAction(workspaceId, threadId);
  const enter = useEnterThread(workspaceId);
  const open = useMutation({
    mutationFn: async (create: (id: string) => Promise<{ id: string }>) =>
      enter((await create(threadId)).id),
    onSuccess: onClose,
  });
  const failure = summarize.error ?? open.error;
  if (!writes) return null;
  return (
    <>
      <div className="m-box">
        <RowButton
          chevron={false}
          title={summarize.label}
          text={summarize.info || undefined}
          disabled={summarize.disabled}
          onClick={summarize.run}
        />
        <RowButton
          chevron={false}
          title={t("sessions.new")}
          text={t("info.newHint")}
          disabled={open.isPending}
          onClick={() => open.mutate(newThread)}
        />
        <RowButton
          chevron={false}
          title={t("info.temporary")}
          text={t("info.temporaryHint")}
          disabled={open.isPending}
          onClick={() => open.mutate(temporaryThread)}
        />
      </div>
      {failure ? (
        <p role="alert" className="m-err">
          {failure.message}
        </p>
      ) : null}
    </>
  );
}

/** A birth left on the way: it can still be given up from its conversation. */
function Unfinished({ agentId }: { agentId: string }) {
  const { t } = useTranslation("birth");
  const navigate = useNavigate();
  return (
    <div className="m-pan">
      <p>{t("discard.unfinished")}</p>
      <DiscardButton
        agentId={agentId}
        onDiscarded={() => void navigate({ to: "/messages" })}
      />
    </div>
  );
}

function AgentSettings({ agent }: { agent: AgentSummary }) {
  const { t } = useTranslation(["chat", "agents"]);
  const navigate = useNavigate();
  const open = (tab: AgentTab) =>
    void navigate({
      to: "/agents/$agentId",
      params: { agentId: agent.id },
      search: { tab },
    });
  return (
    <>
      <h3 className="m-sub">{t("chat:info.settings", { name: agent.name })}</h3>
      <div className="m-box">
        {visibleAgentTabs(agent.personal === true).map((tab) => (
          <RowButton
            key={tab}
            title={t(`agents:tabs.${tab}.label`)}
            aside={
              tab === "model" ? (
                <span className="m-val">
                  <ModelLabel model={agent.model} />
                </span>
              ) : undefined
            }
            onClick={() => open(tab)}
          />
        ))}
      </div>
    </>
  );
}

/** An agent's sheet, opened from the top of its conversation. */
export function AgentInfo({
  agent,
  dm,
  ...place
}: Place & { agent: AgentSummary; dm: Dm | undefined }) {
  const { t } = useTranslation("chat");
  const navigate = useNavigate();
  const status = useAgentStatuses()?.[agent.id];
  const label = useStatusLabel();
  const computer = useComputer(agent.id).data;
  const main = useMainAgent()?.agent.id === agent.id;
  const { workspaceId, threadId, onClose, onCall } = place;
  return (
    <Sheet label={agent.name} onClose={onClose}>
      <Hero
        hue={agent.appearance.hue}
        face={<Face who={agent} size={104} />}
        name={agent.name}
      >
        <p>{agent.title}</p>
        <p className="m-hndl">
          @{agent.handle}
          {status === undefined ? null : ` · ${label(status)}`}
        </p>
        {agent.description ? <p>{agent.description}</p> : null}
      </Hero>
      {agent.nascent ? <Unfinished agentId={agent.id} /> : null}
      <Quick
        workspaceId={workspaceId}
        channelId={dm?.channelId}
        muted={dm?.muted === true}
        onCall={
          onCall &&
          (() => {
            onClose();
            onCall();
          })
        }
        onScreen={
          computer?.enabled === true
            ? () => {
                onClose();
                void navigate({
                  to: "/w/$workspaceId/t/$threadId",
                  params: { workspaceId, threadId },
                  search: { screen: agent.id },
                });
              }
            : undefined
        }
      />
      <div className="m-box">
        <RowButton
          chevron={false}
          title={t(main ? "info.isMain" : "info.setMain")}
          text={t("info.mainHint")}
          disabled={main}
          onClick={() => setMainAgentId(agent.id)}
        />
      </div>
      <Conversations {...place} />
      <AgentSettings agent={agent} />
      <Actions {...place} />
      <DevtoolsLine threadId={place.threadId} onOpen={place.onClose} />
    </Sheet>
  );
}

/** A room's sheet: who is in it, and its settings for whoever runs it. */
export function RoomInfo({
  room,
  name,
  subtitle,
  members,
  ...place
}: Place & {
  room: SidebarRoom;
  name: string;
  subtitle: string;
  members: readonly SidebarMember[];
}) {
  const { t } = useTranslation("chat");
  const [settings, setSettings] = useState(false);
  const { workspaceId, onClose, onCall } = place;
  return (
    <Sheet label={name} onClose={onClose}>
      <Hero hue={hueFor(room.id)} face={<RoomTile room={room} />} name={name}>
        <p>{room.description || subtitle}</p>
      </Hero>
      <Quick
        workspaceId={workspaceId}
        channelId={room.id}
        muted={room.muted}
        onCall={
          onCall &&
          (() => {
            onClose();
            onCall();
          })
        }
        onScreen={undefined}
      />
      {room.mayManage ? (
        <div className="m-box">
          <RowButton
            title={t("info.room")}
            text={t("info.roomHint")}
            onClick={() => setSettings(true)}
          />
        </div>
      ) : null}
      <Conversations {...place} />
      <MembersList members={members} workspaceId={workspaceId} />
      <Actions {...place} />
      <DevtoolsLine threadId={place.threadId} onOpen={place.onClose} />
      {settings ? (
        <RoomSettingsSheet
          workspaceId={workspaceId}
          roomId={room.id}
          onClose={() => setSettings(false)}
        />
      ) : null}
    </Sheet>
  );
}
