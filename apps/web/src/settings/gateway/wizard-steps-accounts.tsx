import { Switch } from "../../kit/controls.tsx";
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
        <div className="flex items-center gap-[13px] py-[5px]">
          <span className="flex flex-1 flex-col">
            <span className="font-medium text-ink">
              {t("steps.matrix.e2eeLabel")}
            </span>
            <span className="t3 text-[13px]">{t("steps.matrix.e2eeHint")}</span>
          </span>
          <Switch
            label={t("steps.matrix.e2eeLabel")}
            checked={form.e2ee}
            onChange={(e2ee) => patch({ e2ee })}
          />
        </div>
      ),
    },
  ];
}
