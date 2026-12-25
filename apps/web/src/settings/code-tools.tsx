import { type Provider, sessionModeSchema } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { Box, Pill } from "../kit/bits.tsx";
import { Row } from "../kit/row.tsx";
import { providerBrand } from "../models/provider-brand.ts";
import { useProviders } from "../onboarding/queries.ts";
import { Face } from "../shell/faces.tsx";
import { Select } from "../ui/select.tsx";
import type { CodePartProps } from "./code-parts.ts";
import { DefaultResponder } from "./code-responder.tsx";
import { ProviderBadge } from "./kit.tsx";
import { accountName } from "./relay-section.tsx";
import { useSubscriptionStatus } from "./subscription-queries.ts";

function AgentLines({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("settings");
  const agents = useAgents();
  const list = (agents.data?.agents ?? []).filter(
    (one) => one.workspaceId === workspaceId && !one.personal,
  );
  if (agents.isError)
    return (
      <p role="alert" className="m-err">
        {t("code.tools.agentsFailed")}
      </p>
    );
  if (agents.isPending)
    return <p className="m-none">{t("code.tools.loading")}</p>;
  if (list.length === 0)
    return <p className="m-none">{t("code.tools.noAgents")}</p>;
  return list.map((agent) => (
    <Row
      key={agent.id}
      lead={<Face who={agent} size={36} />}
      title={agent.name}
      text={`@${agent.handle}`}
      aside={<Pill tone="good">{t("code.tools.ready")}</Pill>}
    />
  ));
}

function HarnessLine({
  preset,
  provider,
}: {
  preset: "claude" | "chatgpt";
  provider: Provider | undefined;
}) {
  const { t } = useTranslation("settings");
  const { label } = providerBrand(preset);
  const status = useSubscriptionStatus(provider?.id);
  const linked = provider !== undefined && status.data?.state === "connected";
  const checking =
    provider !== undefined && status.isPending && status.data === undefined;
  const state = linked
    ? t("code.tools.linked")
    : checking
      ? t("code.tools.checking")
      : t("code.tools.unlinked");
  return (
    <Row
      lead={<ProviderBadge preset={preset} />}
      title={provider ? accountName(provider) : label}
      text={
        linked
          ? t("code.tools.account")
          : t("code.tools.harnessHint", { name: label })
      }
      aside={<Pill tone={linked ? "good" : "plain"}>{state}</Pill>}
    />
  );
}

function ProviderLine({ provider }: { provider: Provider }) {
  const { t } = useTranslation("settings");
  const { label } = providerBrand(provider.preset);
  const named = accountName(provider);
  return (
    <Row
      lead={<ProviderBadge preset={provider.preset} />}
      title={label}
      text={named === label ? t("code.tools.account") : named}
      aside={<Pill tone="good">{t("code.tools.linked")}</Pill>}
    />
  );
}

function ProviderLines({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("settings");
  const providers = useProviders(workspaceId);
  if (providers.isError)
    return (
      <p role="alert" className="m-err">
        {t("code.tools.providersFailed")}
      </p>
    );
  const list = providers.data ?? [];
  const claude = list.find((one) => one.preset === "claude");
  const codex = list.find((one) => one.preset === "chatgpt");
  const others = list.filter(
    (one) => !["claude", "chatgpt", "elevenlabs"].includes(one.preset),
  );
  return (
    <>
      <HarnessLine preset="claude" provider={claude} />
      <HarnessLine preset="chatgpt" provider={codex} />
      {others.map((provider) => (
        <ProviderLine key={provider.id} provider={provider} />
      ))}
    </>
  );
}

function DefaultMode({
  settings,
  disabled,
  onChange,
}: Pick<CodePartProps, "settings" | "disabled" | "onChange">) {
  const { t } = useTranslation(["settings", "projects"]);
  return (
    <Row
      title={t("settings:code.fields.mode")}
      text={t("settings:code.fields.modeHint")}
      aside={
        <Select
          className="m-stsel"
          label={t("settings:code.fields.mode")}
          value={settings.defaultMode ?? ""}
          disabled={disabled}
          options={[
            { id: "", label: t("settings:code.fields.modeAuto") },
            ...sessionModeSchema.options.map((mode) => ({
              id: mode,
              label: t(`projects:code.mode.${mode}`),
            })),
          ]}
          onChange={(id) => {
            const parsed = sessionModeSchema.safeParse(id);
            onChange({ defaultMode: parsed.success ? parsed.data : null });
          }}
        />
      }
    />
  );
}

/** What answers in code, and what a new conversation starts with. */
export function CodeTools({
  workspaceId,
  settings,
  disabled,
  onChange,
}: CodePartProps) {
  const { t } = useTranslation("settings");
  return (
    <>
      <Box title={t("code.tools.agents")}>
        <AgentLines workspaceId={workspaceId} />
      </Box>
      <Box title={t("code.tools.harnesses")}>
        <ProviderLines workspaceId={workspaceId} />
      </Box>
      <Box title={t("code.tools.start")}>
        <DefaultMode
          settings={settings}
          disabled={disabled}
          onChange={onChange}
        />
        <DefaultResponder
          workspaceId={workspaceId}
          settings={settings}
          disabled={disabled}
          onChange={onChange}
        />
      </Box>
    </>
  );
}
