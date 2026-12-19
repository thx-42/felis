import {
  type CreateGatewayConnection,
  type GatewayConnection,
  type GatewayConnectionConfig,
  type GatewayNetwork,
  type GatewayOverview,
  type GatewaySecrets,
  imessageModes,
  type SidebarMember,
  type UpdateGatewayConnection,
  type WhatsAppMode,
  whatsappModes,
} from "@felis/shared";
import type { WizardForm, WizardRequest, WizardStep } from "./types.ts";
import { initialMode } from "./wizard-modes.ts";

function secretsOf(
  entries: Record<string, string>,
): GatewaySecrets | undefined {
  const clean: Record<string, string> = {};
  for (const [key, raw] of Object.entries(entries)) {
    const value = raw.trim();
    if (value !== "") clean[key] = value;
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

function withSecrets(secrets: GatewaySecrets | undefined): {
  secrets?: GatewaySecrets;
} {
  return secrets === undefined ? {} : { secrets };
}

export function initialForm(
  request: WizardRequest,
  overview: GatewayOverview,
  agents: readonly SidebarMember[],
): WizardForm {
  const connection = request.reconnect;
  const machineId =
    connection?.config.machineId ??
    overview.macMachines.find((machine) => machine.online)?.id ??
    overview.macMachines[0]?.id ??
    "";
  return {
    name: connection?.name ?? "",
    agentMemberId: connection?.agentMemberId ?? agents[0]?.id ?? "",
    waMode: initialMode(
      request,
      connection,
      "whatsapp",
      whatsappModes,
      "phone",
    ),
    imMode: initialMode(request, connection, "imessage", imessageModes, "mac"),
    phoneNumber: connection?.config.phoneNumber ?? "",
    botToken: "",
    appToken: "",
    apiKey: "",
    accessToken: "",
    phoneNumberId: connection?.config.phoneNumberId ?? "",
    webhookVerifyToken: "",
    appSecret: "",
    matrixServer: connection?.config.homeserverUrl ?? "",
    matrixUser: connection?.config.matrixUserId ?? "",
    matrixPassword: "",
    e2ee: connection?.config.e2ee ?? true,
    machineId,
    photonProjectId: connection?.config.photonProjectId ?? "",
    projectSecret: "",
  };
}

function whatsappCreate(form: WizardForm): CreateGatewayConnection {
  const base = {
    network: "whatsapp" as const,
    mode: form.waMode,
    name: form.name.trim(),
    agentMemberId: form.agentMemberId,
  };
  if (form.waMode === "phone") {
    return { ...base, config: { phoneNumber: form.phoneNumber.trim() } };
  }
  if (form.waMode === "cloud") {
    const config: GatewayConnectionConfig = {
      phoneNumberId: form.phoneNumberId.trim(),
    };
    return {
      ...base,
      config,
      ...withSecrets(
        secretsOf({
          accessToken: form.accessToken,
          webhookVerifyToken: form.webhookVerifyToken,
          appSecret: form.appSecret,
        }),
      ),
    };
  }
  if (form.waMode === "agent") {
    return { ...base, ...withSecrets(secretsOf({ apiKey: form.apiKey })) };
  }
  return base;
}

export function buildCreateInput(
  network: GatewayNetwork,
  form: WizardForm,
): CreateGatewayConnection {
  if (network === "whatsapp") return whatsappCreate(form);
  const base = {
    network,
    name: form.name.trim(),
    agentMemberId: form.agentMemberId,
  };
  if (network === "telegram" || network === "discord") {
    return { ...base, ...withSecrets(secretsOf({ botToken: form.botToken })) };
  }
  if (network === "slack") {
    return {
      ...base,
      config: { slackAppName: form.name.trim() },
      ...withSecrets(
        secretsOf({ botToken: form.botToken, appToken: form.appToken }),
      ),
    };
  }
  if (network === "matrix") {
    const config: GatewayConnectionConfig = { e2ee: form.e2ee };
    if (form.matrixServer.trim() !== "") {
      config.homeserverUrl = form.matrixServer.trim();
    }
    if (form.matrixUser.trim() !== "") {
      config.matrixUserId = form.matrixUser.trim();
    }
    return {
      ...base,
      config,
      ...withSecrets(secretsOf({ password: form.matrixPassword })),
    };
  }
  if (network === "imessage" && form.imMode === "photon") {
    return {
      ...base,
      mode: "photon",
      config: { photonProjectId: form.photonProjectId.trim() },
      ...withSecrets(secretsOf({ projectSecret: form.projectSecret })),
    };
  }
  return { ...base, config: { machineId: form.machineId } };
}

export function buildUpdateInput(
  form: WizardForm,
  connection: GatewayConnection,
): UpdateGatewayConnection {
  if (connection.network === "whatsapp") {
    if (form.waMode === "agent") {
      return withSecrets(secretsOf({ apiKey: form.apiKey }));
    }
    if (form.waMode === "cloud") {
      const config: GatewayConnectionConfig = { ...connection.config };
      if (form.phoneNumberId.trim() !== "") {
        config.phoneNumberId = form.phoneNumberId.trim();
      }
      return {
        config,
        ...withSecrets(
          secretsOf({
            accessToken: form.accessToken,
            webhookVerifyToken: form.webhookVerifyToken,
            appSecret: form.appSecret,
          }),
        ),
      };
    }
    return {};
  }
  if (connection.network === "telegram" || connection.network === "discord") {
    return withSecrets(secretsOf({ botToken: form.botToken }));
  }
  if (connection.network === "imessage" && form.imMode === "photon") {
    const config: GatewayConnectionConfig = { ...connection.config };
    if (form.photonProjectId.trim() !== "") {
      config.photonProjectId = form.photonProjectId.trim();
    }
    return {
      config,
      ...withSecrets(secretsOf({ projectSecret: form.projectSecret })),
    };
  }
  if (connection.network === "slack") {
    return withSecrets(
      secretsOf({ botToken: form.botToken, appToken: form.appToken }),
    );
  }
  if (connection.network === "matrix") {
    const config: GatewayConnectionConfig = {
      ...connection.config,
      e2ee: form.e2ee,
    };
    if (form.matrixServer.trim() !== "") {
      config.homeserverUrl = form.matrixServer.trim();
    }
    if (form.matrixUser.trim() !== "") {
      config.matrixUserId = form.matrixUser.trim();
    }
    return {
      config,
      ...withSecrets(secretsOf({ password: form.matrixPassword })),
    };
  }
  return {
    config: {
      ...connection.config,
      ...(form.machineId === "" ? {} : { machineId: form.machineId }),
    },
  };
}

export function filterReconnectSteps(
  network: GatewayNetwork,
  mode: WhatsAppMode,
  steps: readonly WizardStep[],
): WizardStep[] {
  if (network === "whatsapp") {
    if (mode === "agent") {
      return steps.filter((step) => step.id === "agentKey");
    }
    return steps.filter((step) => step.id !== "method");
  }
  if (network === "imessage") {
    return steps.filter((step) => step.id !== "method");
  }
  return [...steps];
}

export function restartsOnMount(
  request: WizardRequest,
  mode: WhatsAppMode,
): boolean {
  return (
    request.reconnect !== undefined &&
    request.network === "whatsapp" &&
    (mode === "phone" || mode === "qr")
  );
}

export function stepReady(
  stepId: WizardStep["id"],
  form: WizardForm,
  reconnect: GatewayConnection | undefined,
  network: GatewayNetwork,
): boolean {
  if (reconnect === undefined) {
    if (form.name.trim() === "" || form.agentMemberId === "") return false;
  }
  switch (stepId) {
    case "token":
      return reconnect !== undefined || form.botToken.trim() !== "";
    case "tokens": {
      const bot = form.botToken.trim();
      const app = form.appToken.trim();
      if (reconnect !== undefined) {
        return (bot === "" && app === "") || (bot !== "" && app !== "");
      }
      return bot !== "" && app !== "";
    }
    case "account":
      return (
        reconnect !== undefined ||
        (form.matrixServer.trim() !== "" &&
          form.matrixUser.trim() !== "" &&
          form.matrixPassword.trim() !== "")
      );
    case "mac":
      return form.machineId !== "";
    case "method":
      if (network === "imessage") return true;
      return form.waMode !== "phone" || form.phoneNumber.trim() !== "";
    case "cloud":
      return (
        form.phoneNumberId.trim() !== "" &&
        (reconnect !== undefined || form.accessToken.trim() !== "")
      );
    case "photon":
      return (
        form.photonProjectId.trim() !== "" &&
        (reconnect !== undefined || form.projectSecret.trim() !== "")
      );
    case "agentKey":
      return form.apiKey.trim() !== "";
    default:
      return true;
  }
}
