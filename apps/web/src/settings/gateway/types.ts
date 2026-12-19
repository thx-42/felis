import type {
  GatewayConnection,
  GatewayNetwork,
  GatewayOverview,
  ImessageMode,
  SidebarMember,
  WhatsAppMode,
} from "@felis/shared";
import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import type { People } from "../../manage/queries.ts";
import type {
  useCreateGatewayConnection,
  useReconnectGatewayConnection,
  useUpdateGatewayConnection,
} from "./api.ts";

/** What opens the connection wizard: a new connection, or an existing one to reconnect. */
export type WizardRequest = {
  network: GatewayNetwork;
  mode?: WhatsAppMode | ImessageMode;
  reconnect?: GatewayConnection;
};

export type WizardForm = {
  name: string;
  agentMemberId: string;
  waMode: WhatsAppMode;
  imMode: ImessageMode;
  phoneNumber: string;
  botToken: string;
  appToken: string;
  apiKey: string;
  accessToken: string;
  phoneNumberId: string;
  webhookVerifyToken: string;
  appSecret: string;
  matrixServer: string;
  matrixUser: string;
  matrixPassword: string;
  e2ee: boolean;
  machineId: string;
  photonProjectId: string;
  projectSecret: string;
};

export type WizardPatch = (patch: Partial<WizardForm>) => void;

export type StepId =
  | "create"
  | "token"
  | "invite"
  | "link"
  | "method"
  | "code"
  | "qr"
  | "cloud"
  | "photon"
  | "agentCreate"
  | "agentKey"
  | "mac"
  | "auth"
  | "account"
  | "e2ee"
  | "tokens";

export type WizardStep = {
  id: StepId;
  title: string;
  content: ReactNode;
};

export type StepContext = {
  t: TFunction<"gateway">;
  form: WizardForm;
  patch: WizardPatch;
  reconnect: GatewayConnection | undefined;
  overview: GatewayOverview;
  people: People;
  agentName: string;
  vaultName: string | undefined;
};

export type WizardFlowProps = {
  workspaceId: string;
  people: People;
  overview: GatewayOverview;
  request: WizardRequest;
  onRefresh: () => Promise<unknown>;
};

export type WizardFormState = {
  form: WizardForm;
  patch: WizardPatch;
  agents: SidebarMember[];
};

export type WizardPhaseState = {
  stepIndex: number;
  setStepIndex: (index: number) => void;
  created: GatewayConnection | undefined;
  setCreated: (connection: GatewayConnection | undefined) => void;
  finished: boolean;
  setFinished: (finished: boolean) => void;
  error: unknown;
  setError: (error: unknown) => void;
};

export type WizardMutations = {
  create: ReturnType<typeof useCreateGatewayConnection>;
  update: ReturnType<typeof useUpdateGatewayConnection>;
  restart: ReturnType<typeof useReconnectGatewayConnection>;
};
