import {
  type GatewayNetwork,
  gatewayCommandNames,
  gatewaySlackManifest,
} from "@felis/shared";
import { imessageSteps } from "./imessage-wizard-step.tsx";
import type { StepContext, WizardStep } from "./types.ts";
import { CopyButton, ExternalLink, SecretField } from "./wizard-parts.tsx";
import { matrixSteps } from "./wizard-steps-accounts.tsx";

export function telegramSteps(ctx: StepContext): WizardStep[] {
  const { t, form, patch } = ctx;
  return [
    {
      id: "create",
      title: t("steps.telegram.createTitle"),
      content: (
        <>
          <p className="text-ink-2">{t("steps.telegram.createBody")}</p>
          <ExternalLink href="https://t.me/BotFather">
            {t("steps.telegram.openBotFather")}
          </ExternalLink>
        </>
      ),
    },
    {
      id: "token",
      title: t("steps.telegram.tokenTitle"),
      content: (
        <SecretField
          label={t("steps.telegram.tokenLabel")}
          value={form.botToken}
          onChange={(botToken) => patch({ botToken })}
          placeholder={t("steps.telegram.tokenPlaceholder")}
          vaultName={ctx.vaultName}
        />
      ),
    },
  ];
}

function discordInviteUrl(token: string): string {
  const head = token.trim().split(".")[0] ?? "";
  let clientId = "";
  try {
    const decoded = atob(head);
    if (/^\d+$/.test(decoded)) clientId = decoded;
  } catch {
    clientId = "";
  }
  if (clientId === "") return "https://discord.com/developers/applications";
  return `https://discord.com/oauth2/authorize?client_id=${clientId}&scope=bot&permissions=377957239872`;
}

export function discordSteps(ctx: StepContext): WizardStep[] {
  const { t, form, patch } = ctx;
  return [
    {
      id: "create",
      title: t("steps.discord.createTitle"),
      content: (
        <>
          <p className="text-ink-2">{t("steps.discord.createBody")}</p>
          <ExternalLink href="https://discord.com/developers/applications">
            {t("steps.discord.openPortal")}
          </ExternalLink>
        </>
      ),
    },
    {
      id: "token",
      title: t("steps.discord.tokenTitle"),
      content: (
        <SecretField
          label={t("steps.discord.tokenLabel")}
          value={form.botToken}
          onChange={(botToken) => patch({ botToken })}
          placeholder={t("steps.discord.tokenPlaceholder")}
          vaultName={ctx.vaultName}
        />
      ),
    },
    {
      id: "invite",
      title: t("steps.discord.inviteTitle"),
      content: (
        <>
          <p className="text-ink-2">{t("steps.discord.inviteBody")}</p>
          <ExternalLink href={discordInviteUrl(form.botToken)}>
            {t("steps.discord.inviteButton")}
          </ExternalLink>
        </>
      ),
    },
  ];
}

export function slackSteps(ctx: StepContext): WizardStep[] {
  const { t, form, patch } = ctx;
  const descriptions = Object.fromEntries(
    gatewayCommandNames.map((name) => [
      name,
      t(`steps.slack.commands.${name}`),
    ]),
  ) as Record<(typeof gatewayCommandNames)[number], string>;
  const manifest = gatewaySlackManifest(
    descriptions,
    form.name.trim() || undefined,
  );
  return [
    {
      id: "create",
      title: t("steps.slack.createTitle"),
      content: (
        <>
          <p className="text-ink-2">{t("steps.slack.createBody")}</p>
          <pre className="mono max-h-48 overflow-auto rounded-sm border border-line bg-raised p-3 text-xs whitespace-pre">
            {manifest}
          </pre>
          <div className="flex flex-wrap gap-2">
            <CopyButton
              value={manifest}
              label={t("steps.slack.copyManifest")}
              variant="secondary"
            />
            <ExternalLink href="https://api.slack.com/apps">
              {t("steps.slack.openSlack")}
            </ExternalLink>
          </div>
        </>
      ),
    },
    {
      id: "tokens",
      title: t("steps.slack.tokensTitle"),
      content: (
        <>
          <SecretField
            label={t("steps.slack.botTokenLabel")}
            value={form.botToken}
            onChange={(botToken) => patch({ botToken })}
            vaultName={ctx.vaultName}
          />
          <SecretField
            label={t("steps.slack.appTokenLabel")}
            value={form.appToken}
            onChange={(appToken) => patch({ appToken })}
            vaultName={ctx.vaultName}
          />
        </>
      ),
    },
  ];
}

export function buildNetworkSteps(
  network: Exclude<GatewayNetwork, "whatsapp">,
  ctx: StepContext,
): WizardStep[] {
  switch (network) {
    case "telegram":
      return telegramSteps(ctx);
    case "discord":
      return discordSteps(ctx);
    case "imessage":
      return imessageSteps(ctx);
    case "matrix":
      return matrixSteps(ctx);
    default:
      return slackSteps(ctx);
  }
}
