import type {
  GatewayConnection,
  GatewayNetwork,
  SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Button } from "../../ui/button.tsx";
import { errorText } from "../errors.ts";
import { GatewayDialog } from "./modal.tsx";
import type { WizardForm, WizardPatch, WizardStep } from "./types.ts";
import { StepList, SuccessNote } from "./wizard-parts.tsx";
import { WizardSidebar } from "./wizard-sidebar.tsx";

function WizardFooter({
  finished,
  index,
  total,
  canSubmit,
  busy,
  primaryLabel,
  onPrimary,
  onBack,
  onClose,
}: {
  finished: boolean;
  index: number;
  total: number;
  canSubmit: boolean;
  busy: boolean;
  primaryLabel: string;
  onPrimary: () => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("gateway");
  if (finished) {
    return (
      <div className="flex justify-end border-line border-t px-5 py-3.5">
        <Button variant="accent" onClick={onClose}>
          {t("wizard.done")}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 border-line border-t px-5 py-3.5">
      {index > 0 && index < total - 1 ? (
        <Button variant="ghost" disabled={busy} onClick={onBack}>
          {t("wizard.back")}
        </Button>
      ) : null}
      <span className="flex-1" />
      <Button variant="ghost" onClick={onClose}>
        {t("wizard.cancel")}
      </Button>
      <Button
        variant="accent"
        disabled={busy || !canSubmit}
        onClick={onPrimary}
      >
        {primaryLabel}
      </Button>
    </div>
  );
}

export function WizardLayout({
  label,
  network,
  reconnect,
  form,
  patch,
  agents,
  sameNetworkCount,
  needs,
  steps,
  index,
  finished,
  failure,
  successText,
  primaryLabel,
  canSubmit,
  busy,
  onPrimary,
  onBack,
  onClose,
}: {
  label: string;
  network: GatewayNetwork;
  reconnect: GatewayConnection | undefined;
  form: WizardForm;
  patch: WizardPatch;
  agents: readonly SidebarMember[];
  sameNetworkCount: number;
  needs: readonly string[];
  steps: readonly WizardStep[];
  index: number;
  finished: boolean;
  failure: unknown;
  successText: string;
  primaryLabel: string;
  canSubmit: boolean;
  busy: boolean;
  onPrimary: () => void;
  onBack: () => void;
  onClose: () => void;
}) {
  return (
    <GatewayDialog label={label} onClose={onClose}>
      <div className="grid max-h-[92dvh] min-h-[520px] grid-cols-1 overflow-y-auto md:grid-cols-[260px_minmax(0,1fr)] md:overflow-hidden">
        <WizardSidebar
          network={network}
          reconnect={reconnect}
          form={form}
          patch={patch}
          agents={agents}
          sameNetworkCount={sameNetworkCount}
          needs={needs}
        />
        <div className="flex min-h-0 flex-col">
          <div className="flex flex-1 flex-col gap-4 overflow-auto p-5 md:p-7">
            <StepList steps={steps} index={finished ? steps.length : index} />
            {failure ? (
              <p role="alert" className="text-sm text-danger">
                {errorText(failure)}
              </p>
            ) : null}
            {finished ? <SuccessNote>{successText}</SuccessNote> : null}
          </div>
          <WizardFooter
            finished={finished}
            index={index}
            total={steps.length}
            canSubmit={canSubmit}
            busy={busy}
            primaryLabel={primaryLabel}
            onPrimary={onPrimary}
            onBack={onBack}
            onClose={onClose}
          />
        </div>
      </div>
    </GatewayDialog>
  );
}
