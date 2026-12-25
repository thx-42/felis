import type { GatewayConnection, SidebarMember } from "@felis/shared";
import { whatsappModes } from "@felis/shared";
import type { TFunction } from "i18next";
import { MemberAvatar } from "../../avatar/member-avatar.tsx";
import { cn } from "../../lib/cn.ts";
import { LineIcon } from "../../ui/line-icon.tsx";
import { glyphs } from "./glyphs.ts";
import type { StepContext, WizardStep } from "./types.ts";
import { WebhookBlock, WhatsAppAuthStep } from "./whatsapp-auth-step.tsx";
import { SecretField, TextField, WarningBox } from "./wizard-parts.tsx";

export type WhatsAppStepContext = StepContext & {
  workspaceId: string;
  created: GatewayConnection | undefined;
};

function MethodOptions({
  selected,
  onPick,
  t,
}: {
  selected: StepContext["form"]["waMode"];
  onPick: (mode: StepContext["form"]["waMode"]) => void;
  t: TFunction<"gateway">;
}) {
  return (
    <fieldset className="m-0 grid min-w-0 grid-cols-1 gap-[8px] border-0 p-0 sm:grid-cols-2">
      <legend className="sr-only">{t("steps.whatsapp.methodAria")}</legend>
      {whatsappModes.map((mode) => (
        <button
          key={mode}
          type="button"
          aria-pressed={selected === mode}
          onClick={() => onPick(mode)}
          className={cn(
            "rounded-sm border px-[13px] py-[13px] text-left text-sm font-semibold",
            selected === mode
              ? "border-accent bg-accent-soft"
              : "border-line-2 bg-surface hover:bg-hover",
          )}
        >
          {t(`steps.whatsapp.methods.${mode}`)}
        </button>
      ))}
    </fieldset>
  );
}

function AgentLimits({ t }: { t: TFunction<"gateway"> }) {
  const limits = [
    { icon: glyphs.check, key: "agentLimitSolo" },
    { icon: glyphs.lock, key: "agentLimitE2ee" },
    { icon: glyphs.plus, key: "agentLimitMax" },
  ] as const;
  return (
    <ul className="flex list-none flex-col gap-2 p-0 text-[13px] text-ink-2">
      {limits.map((limit) => (
        <li key={limit.key} className="flex gap-2">
          <LineIcon
            d={limit.icon}
            className="mt-0.5 size-4 flex-none text-ink-3"
          />
          <span>{t(`steps.whatsapp.${limit.key}`)}</span>
        </li>
      ))}
    </ul>
  );
}

function MethodContent({ ctx }: { ctx: WhatsAppStepContext }) {
  const { t, form, patch } = ctx;
  const mode = form.waMode;
  return (
    <>
      <MethodOptions
        selected={mode}
        onPick={(waMode) => patch({ waMode })}
        t={t}
      />
      {mode === "phone" ? (
        <>
          <TextField
            label={t("steps.whatsapp.phoneLabel")}
            value={form.phoneNumber}
            onChange={(phoneNumber) => patch({ phoneNumber })}
            type="tel"
            inputMode="tel"
            mono
          />
          <p className="t3 text-[13px]">{t("steps.whatsapp.phoneHint")}</p>
          <WarningBox>{t("steps.whatsapp.phoneWarn")}</WarningBox>
        </>
      ) : mode === "agent" ? (
        <>
          <p className="text-ink-2">{t("steps.whatsapp.agentIntro")}</p>
          <AgentLimits t={t} />
        </>
      ) : mode === "qr" ? (
        <>
          <p className="text-ink-2">{t("steps.whatsapp.qrIntro")}</p>
          <WarningBox>{t("steps.whatsapp.phoneWarn")}</WarningBox>
        </>
      ) : (
        <p className="text-ink-2">{t("steps.whatsapp.cloudIntro")}</p>
      )}
    </>
  );
}

function CloudFields({ ctx }: { ctx: WhatsAppStepContext }) {
  const { t, form, patch, created } = ctx;
  return (
    <>
      <TextField
        label={t("steps.whatsapp.cloudPhoneIdLabel")}
        value={form.phoneNumberId}
        onChange={(phoneNumberId) => patch({ phoneNumberId })}
        mono
      />
      <SecretField
        label={t("steps.whatsapp.cloudTokenLabel")}
        value={form.accessToken}
        onChange={(accessToken) => patch({ accessToken })}
        vaultName={ctx.vaultName}
      />
      <SecretField
        label={t("steps.whatsapp.cloudAppSecretLabel")}
        value={form.appSecret}
        onChange={(appSecret) => patch({ appSecret })}
      />
      <SecretField
        label={t("steps.whatsapp.cloudVerifyTokenLabel")}
        value={form.webhookVerifyToken}
        onChange={(webhookVerifyToken) => patch({ webhookVerifyToken })}
      />
      {created ? <WebhookBlock connectionId={created.id} /> : null}
    </>
  );
}

function AgentCreateContent({
  t,
  agentName,
  agent,
}: {
  t: TFunction<"gateway">;
  agentName: string;
  agent: SidebarMember | undefined;
}) {
  return (
    <>
      <div className="flex flex-wrap items-start gap-[21px]">
        <div className="flex flex-none flex-col items-center gap-2">
          <MemberAvatar member={agent} size={88} />
        </div>
        <ol className="flex min-w-[220px] flex-1 list-decimal flex-col gap-2 pl-[21px] text-sm text-ink-2">
          <li>{t("steps.whatsapp.agentStep1")}</li>
          <li>{t("steps.whatsapp.agentStep2", { agent: agentName })}</li>
          <li>{t("steps.whatsapp.agentStep3")}</li>
        </ol>
      </div>
      <p className="t3 text-[13px]">{t("steps.whatsapp.agentNotVisible")}</p>
    </>
  );
}

function AgentKeyContent({ ctx }: { ctx: WhatsAppStepContext }) {
  const { t, form, patch } = ctx;
  return (
    <SecretField
      label={t("steps.whatsapp.agentKeyLabel")}
      value={form.apiKey}
      onChange={(apiKey) => patch({ apiKey })}
      placeholder={t("steps.whatsapp.agentKeyPlaceholder")}
      vaultName={ctx.vaultName}
    />
  );
}

export function whatsappSteps(ctx: WhatsAppStepContext): WizardStep[] {
  const { t, form, created, workspaceId, agentName, people, overview } = ctx;
  const agent = people.members.find((one) => one.id === form.agentMemberId);
  const agentSteps: WizardStep[] = [
    {
      id: "agentCreate",
      title: t("steps.whatsapp.agentCreateTitle"),
      content: <AgentCreateContent t={t} agentName={agentName} agent={agent} />,
    },
    {
      id: "agentKey",
      title: t("steps.whatsapp.agentKeyTitle"),
      content: <AgentKeyContent ctx={ctx} />,
    },
  ];
  if (!overview.canManage) return agentSteps;
  const method: WizardStep = {
    id: "method",
    title: t("steps.whatsapp.methodTitle"),
    content: <MethodContent ctx={ctx} />,
  };
  if (form.waMode === "phone") {
    return [
      method,
      {
        id: "code",
        title: t("steps.whatsapp.codeStepTitle"),
        content: (
          <WhatsAppAuthStep
            workspaceId={workspaceId}
            connectionId={created?.id}
            mode="phone"
          />
        ),
      },
    ];
  }
  if (form.waMode === "qr") {
    return [
      method,
      {
        id: "qr",
        title: t("steps.whatsapp.qrStepTitle"),
        content: (
          <WhatsAppAuthStep
            workspaceId={workspaceId}
            connectionId={created?.id}
            mode="qr"
          />
        ),
      },
    ];
  }
  if (form.waMode === "cloud") {
    return [
      method,
      {
        id: "cloud",
        title: t("steps.whatsapp.cloudStepTitle"),
        content: <CloudFields ctx={ctx} />,
      },
    ];
  }
  return [method, ...agentSteps];
}
