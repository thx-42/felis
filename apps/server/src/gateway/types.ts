import type {
  CreateGatewayConnection,
  GatewayAttachment,
  GatewayConnection,
  GatewayNetwork,
  GatewayOverview,
  GatewayPairing,
  GatewayWhatsAppAuth,
  ImessageBridgeAck,
  ImessageBridgeOutboxItem,
  Locale,
  ToolDecision,
  UpdateGatewayConnection,
} from "@felis/shared";
import type { Logger } from "pino";
import type { gatewayConnection } from "../db/gateway-schema.ts";
import type { RunProgressEvent, RunProgressJob } from "../runs/progress.ts";
import type { PairingResult } from "./pairing.ts";

/** A row of the gateway_connection table, as adapters see it. */
export type GatewayConnectionRow = typeof gatewayConnection.$inferSelect;

/** A file a person sent from a messaging app; downloaded only once accepted. */
export type GatewayInboundFile = {
  name: string;
  mimeType?: string | undefined;
  /** Bytes as the network announced them, when it does. */
  size?: number | undefined;
  download: () => Promise<Uint8Array>;
};

/** A message an adapter read from an external network. */
export type GatewayInboundMessage = {
  externalMessageId: string;
  externalChatId: string;
  externalThreadId?: string | undefined;
  externalChatTitle?: string | undefined;
  externalUserId: string;
  externalLabel?: string | undefined;
  bodyText: string;
  isGroup?: boolean | undefined;
  mentionedBot?: boolean | undefined;
  /** The account this connection speaks as: `<@id>` mentions of it name the agent. */
  botExternalId?: string | undefined;
  attachments?: GatewayAttachment[] | undefined;
  /** Files sent with the message (photos, documents); the text may be empty. */
  files?: GatewayInboundFile[] | undefined;
  sentAt?: number | undefined;
};

/** A human's answer to an approval, from a native button or menu. */
export type GatewayApprovalAction = {
  toolCallId: string;
  allow: boolean;
  externalChatId: string;
  externalThreadId?: string | undefined;
  externalUserId: string;
  externalLabel?: string | undefined;
};

/** Where an adapter sends a message. */
export type GatewayTarget = {
  externalChatId: string;
  externalThreadId?: string | undefined;
};

/** Text (and optional files) going out to an external network. */
export type GatewayOutboundMessage = GatewayTarget & {
  bodyText: string;
  attachments?: GatewayAttachment[] | undefined;
};

/** An approval request shown as native buttons. */
export type GatewayApprovalPrompt = GatewayTarget & {
  toolCallId: string;
  summary: string;
  allowLabel: string;
  denyLabel: string;
};

/** A reply being written live to an external chat. */
export type GatewayStreamMessage = GatewayTarget & {
  streamId: string;
  bodyText: string;
};

/** What an adapter reports back to the service. */
export type GatewayAdapterCallbacks = {
  onMessage(message: GatewayInboundMessage): Promise<void>;
  onApproval(action: GatewayApprovalAction): Promise<void>;
  /** WhatsApp pairing-code and QR state, when the adapter tracks it. */
  onAuth?(state: GatewayWhatsAppAuth): void;
};

/** What an adapter gets when the service starts it. */
export type GatewayAdapterContext = {
  connection: GatewayConnectionRow;
  resolveSecret(key: string): string;
  logger: Logger;
  dataDir: string;
  origin: string;
  locale: Locale;
  callbacks: GatewayAdapterCallbacks;
};

/** One messaging network's adapter. */
export type GatewayFile = { name: string; mimeType: string; bytes: Buffer };

export type GatewayAdapter = {
  sendFile?(target: GatewayTarget, file: GatewayFile): Promise<void>;
  readonly supportsButtons: boolean;
  start(): Promise<void>;
  stop(): Promise<void>;
  send(message: GatewayOutboundMessage): Promise<void>;
  sendTyping?(target: GatewayTarget): Promise<void> | void;
  sendApproval?(prompt: GatewayApprovalPrompt): Promise<void>;
  /** Shows the text written so far, when the network can stream a reply. */
  streamReply?(message: GatewayStreamMessage): Promise<void>;
  /** Persists the final text of a reply written live. */
  finishStream?(message: GatewayStreamMessage): Promise<void>;
  handleWebhook?(request: Request): Promise<Response>;
};

/** Builds an adapter for one connection. */
export type GatewayAdapterFactory = (
  context: GatewayAdapterContext,
) => GatewayAdapter | Promise<GatewayAdapter>;

/** The slice of the run service the Gateway core uses. */
export type GatewayRuns = {
  respond(
    threadId: string,
    posted?: { messageId: string; bodyMd: string; userId: string },
    agents?: string[],
  ): void;
  decide(input: {
    userId: string;
    toolCallId: string;
    decision: ToolDecision;
  }): Promise<{ yes: number; of: number } | undefined>;
  stopThread(threadId: string): Promise<void>;
  runningIn(threadId: string): string | undefined;
  signals: { notify(workspaceId: string): void };
};

export type GatewayTurnJob = {
  runId: string;
  threadId: string;
  workspaceId: string;
  agentMemberId: string;
};

export type GatewayMemberNotice = {
  title: string;
  body: string;
  url: string;
};

export type GatewayService = {
  sendFile(job: GatewayTurnJob, file: GatewayFile): Promise<void>;
  registerAdapter(
    network: GatewayNetwork,
    factory: GatewayAdapterFactory,
  ): void;
  startAll(): Promise<void>;
  stopAll(): Promise<void>;
  startConnection(connectionId: string): Promise<void>;
  stopConnection(connectionId: string): Promise<void>;
  reconnectConnection(connectionId: string): Promise<void>;
  whatsappAuthOf(connectionId: string): GatewayWhatsAppAuth | undefined;
  handleWebhook(connectionId: string, request: Request): Promise<Response>;
  handleImessageIncoming(connectionId: string, payload: unknown): Promise<void>;
  pollImessageOutbox(connectionId: string): ImessageBridgeOutboxItem[];
  ackImessageOutbox(connectionId: string, ack: ImessageBridgeAck): void;
  getOverview(
    workspaceId: string,
    userId: string,
    onlineMachines?: Set<string>,
  ): GatewayOverview;
  createConnection(
    workspaceId: string,
    userId: string,
    input: CreateGatewayConnection,
  ): GatewayConnection;
  updateConnection(
    workspaceId: string,
    userId: string,
    connectionId: string,
    input: UpdateGatewayConnection,
  ): GatewayConnection;
  deleteConnection(
    workspaceId: string,
    userId: string,
    connectionId: string,
  ): Promise<void>;
  unlinkMember(
    workspaceId: string,
    userId: string,
    connectionId: string,
    targetMemberId: string,
  ): void;
  setPreference(
    workspaceId: string,
    userId: string,
    connectionId: string | null,
  ): void;
  createPairingCode(
    workspaceId: string,
    userId: string,
    connectionId: string,
  ): GatewayPairing;
  tryConsumePairing(
    connectionId: string,
    externalUserId: string,
    externalLabel: string,
    text: string,
  ): PairingResult;
  resolveLinkedMember(
    connectionId: string,
    externalUserId: string,
  ): { memberId: string; userId: string | null } | undefined;
  handleInbound(
    connectionId: string,
    message: GatewayInboundMessage,
  ): Promise<void>;
  handleApprovalAction(
    connectionId: string,
    action: GatewayApprovalAction,
  ): Promise<void>;
  onTurn(job: GatewayTurnJob, status: "done" | "waiting"): Promise<void>;
  onProgress(job: RunProgressJob, event: RunProgressEvent): Promise<void>;
  notifyMember(
    workspaceId: string,
    userId: string,
    notice: GatewayMemberNotice,
  ): Promise<void>;
};
