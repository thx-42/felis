import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn.ts";
import { Switch } from "../../manage/parts.tsx";
import { LineIcon } from "../../ui/line-icon.tsx";
import { glyphs } from "./glyphs.ts";
import type { StepContext, WizardStep } from "./types.ts";
import { SecretField, TextField } from "./wizard-parts.tsx";

export function matrixSteps(ctx: StepContext): WizardStep[] {
  const { t, form, patch } = ctx;
  return [
    {
      id: "account",
      title: t("steps.matrix.accountTitle"),
      content: (
        <>
          <TextField
            label={t("steps.matrix.serverLabel")}
            value={form.matrixServer}
            onChange={(matrixServer) => patch({ matrixServer })}
            mono
          />
          <TextField
            label={t("steps.matrix.userLabel")}
            value={form.matrixUser}
            onChange={(matrixUser) => patch({ matrixUser })}
            mono
          />
          <SecretField
            label={t("steps.matrix.passwordLabel")}
            value={form.matrixPassword}
            onChange={(matrixPassword) => patch({ matrixPassword })}
            vaultName={ctx.vaultName}
          />
        </>
      ),
    },
    {
      id: "e2ee",
      title: t("steps.matrix.e2eeTitle"),
      content: (
        <div className="flex items-center gap-4 py-1">
          <span className="flex flex-1 flex-col">
            <span className="font-medium text-ink">
              {t("steps.matrix.e2eeLabel")}
            </span>
            <span className="t3 text-[13px]">{t("steps.matrix.e2eeHint")}</span>
          </span>
          <Switch
            label={t("steps.matrix.e2eeLabel")}
            on={form.e2ee}
            onChange={(e2ee) => patch({ e2ee })}
          />
        </div>
      ),
    },
  ];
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
            "flex items-center gap-3 rounded-sm border px-3 py-2.5 text-left disabled:cursor-default disabled:opacity-50",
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
      <ul className="flex list-none flex-col gap-1 p-0">
        {items.map((item) => (
          <li key={item.key} className="flex min-h-10 items-center gap-2.5">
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
  const machine = overview.macMachines.find((one) => one.id === form.machineId);
  return [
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
