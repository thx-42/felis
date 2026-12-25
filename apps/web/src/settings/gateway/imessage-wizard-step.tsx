import { type ImessageMode, imessageModes } from "@felis/shared";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn.ts";
import { LineIcon } from "../../ui/line-icon.tsx";
import { glyphs } from "./glyphs.ts";
import type { StepContext, WizardStep } from "./types.ts";
import { ExternalLink, SecretField, TextField } from "./wizard-parts.tsx";

const photonPortalUrl = "https://app.photon.codes";

function MethodOptions({
  selected,
  onPick,
  t,
}: {
  selected: ImessageMode;
  onPick: (mode: ImessageMode) => void;
  t: TFunction<"gateway">;
}) {
  return (
    <fieldset className="m-0 grid min-w-0 grid-cols-1 gap-[8px] border-0 p-0 sm:grid-cols-2">
      <legend className="sr-only">{t("steps.imessage.methodAria")}</legend>
      {imessageModes.map((mode) => (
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
          {t(`steps.imessage.methods.${mode}`)}
        </button>
      ))}
    </fieldset>
  );
}

function PhotonFields({ ctx }: { ctx: StepContext }) {
  const { t, form, patch } = ctx;
  return (
    <>
      <p className="text-ink-2">{t("steps.imessage.photonIntro")}</p>
      <TextField
        label={t("steps.imessage.photonProjectIdLabel")}
        value={form.photonProjectId}
        onChange={(photonProjectId) => patch({ photonProjectId })}
        mono
      />
      <SecretField
        label={t("steps.imessage.photonProjectSecretLabel")}
        value={form.projectSecret}
        onChange={(projectSecret) => patch({ projectSecret })}
        vaultName={ctx.vaultName}
      />
      <p className="t3 text-[13px]">{t("steps.imessage.photonPortal")}</p>
      <ExternalLink href={photonPortalUrl}>
        {t("steps.imessage.photonOpen")}
      </ExternalLink>
    </>
  );
}

function MacPicker({
  machines,
  selectedId,
  onPick,
}: {
  machines: StepContext["overview"]["macMachines"];
  selectedId: string;
  onPick: (machineId: string) => void;
}) {
  const { t } = useTranslation("gateway");
  if (machines.length === 0) {
    return <p className="t3 text-[13px]">{t("steps.imessage.macEmpty")}</p>;
  }
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
      <legend className="sr-only">{t("steps.imessage.macTitle")}</legend>
      {machines.map((machine) => (
        <button
          key={machine.id}
          type="button"
          aria-pressed={selectedId === machine.id}
          disabled={!machine.online}
          onClick={() => onPick(machine.id)}
          className={cn(
            "flex items-center gap-[13px] rounded-sm border px-[13px] py-[8px] text-left disabled:cursor-default disabled:opacity-50",
            selectedId === machine.id
              ? "border-accent bg-accent-soft"
              : "border-line-2 bg-surface hover:bg-hover",
          )}
        >
          <LineIcon d={glyphs.screen} className="size-4 flex-none text-ink-2" />
          <span className="flex min-w-0 flex-1 flex-col">
            <strong className="truncate text-sm font-medium">
              {machine.name}
            </strong>
            <span className="text-[13px] text-ink-3">
              {machine.online
                ? t("steps.imessage.macOnline")
                : t("steps.imessage.macOffline")}
            </span>
          </span>
          <i
            aria-hidden="true"
            className={cn("dot", machine.online ? "" : "off")}
          />
        </button>
      ))}
    </fieldset>
  );
}

const systemSettingsUrl =
  "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles";

function ImessageChecklist({
  account,
}: {
  account: string | null | undefined;
}) {
  const { t } = useTranslation("gateway");
  const items = [
    {
      key: "messages",
      tone: "ok",
      icon: glyphs.check,
      text: (
        <>
          {t("steps.imessage.messagesConnected")}
          {account ? (
            <span className="t3 text-[13px]"> : {account}</span>
          ) : null}
        </>
      ),
    },
    {
      key: "disk",
      tone: "warn",
      icon: glyphs.warn,
      text: t("steps.imessage.fullDiskAccess"),
    },
    {
      key: "automation",
      tone: "ok",
      icon: glyphs.check,
      text: t("steps.imessage.automationMessages"),
    },
  ] as const;
  return (
    <>
      <ul className="flex list-none flex-col gap-[5px] p-0">
        {items.map((item) => (
          <li key={item.key} className="flex min-h-10 items-center gap-[8px]">
            <LineIcon
              d={item.icon}
              className={cn(
                "size-4 flex-none",
                item.tone === "ok" ? "text-ok" : "text-warn",
              )}
            />
            <span className="min-w-0 flex-1">{item.text}</span>
            {item.key === "disk" ? (
              <a href={systemSettingsUrl} className="btn btn-sm">
                {t("steps.imessage.openSettings")}
              </a>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="t3 text-[13px]">{t("steps.imessage.macNote")}</p>
    </>
  );
}

export function imessageSteps(ctx: StepContext): WizardStep[] {
  const { t, form, patch, overview } = ctx;
  const method: WizardStep = {
    id: "method",
    title: t("steps.imessage.methodTitle"),
    content: (
      <MethodOptions
        selected={form.imMode}
        onPick={(imMode) => patch({ imMode })}
        t={t}
      />
    ),
  };
  if (form.imMode === "photon") {
    return [
      method,
      {
        id: "photon",
        title: t("steps.imessage.photonTitle"),
        content: <PhotonFields ctx={ctx} />,
      },
    ];
  }
  const machine = overview.macMachines.find((one) => one.id === form.machineId);
  return [
    method,
    {
      id: "mac",
      title: t("steps.imessage.macTitle"),
      content: (
        <MacPicker
          machines={overview.macMachines}
          selectedId={form.machineId}
          onPick={(machineId) => patch({ machineId })}
        />
      ),
    },
    {
      id: "auth",
      title: t("steps.imessage.authTitle"),
      content: <ImessageChecklist account={machine?.imessageAccount} />,
    },
  ];
}
