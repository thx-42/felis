import type { GatewayOverview } from "@felis/shared";
import { useTranslation } from "react-i18next";
import type { People } from "../../manage/queries.ts";
import type { WizardRequest } from "./types.ts";
import { useWizardFlow } from "./use-wizard-flow.tsx";
import { WizardLayout } from "./wizard-layout.tsx";

/** The connection wizard: a new connection, or reconnecting an existing one. */
export function ConnectWizard({
  workspaceId,
  people,
  overview,
  request,
  onClose,
  onRefresh,
}: {
  workspaceId: string;
  people: People;
  overview: GatewayOverview;
  request: WizardRequest;
  onClose: () => void;
  onRefresh: () => Promise<unknown>;
}) {
  const { t } = useTranslation("gateway");
  const flow = useWizardFlow({
    workspaceId,
    people,
    overview,
    request,
    onRefresh,
  });
  return (
    <WizardLayout
      label={
        request.reconnect ? t("wizard.reconnectTitle") : t("wizard.newTitle")
      }
      network={flow.network}
      reconnect={request.reconnect}
      form={flow.form}
      patch={flow.patch}
      agents={flow.agents}
      sameNetworkCount={flow.sameNetworkCount}
      needs={flow.needs}
      steps={flow.steps}
      index={flow.stepIndex}
      finished={flow.finished}
      failure={flow.failure}
      successText={flow.successText}
      primaryLabel={flow.primaryLabel}
      canSubmit={flow.canSubmit}
      canBack={flow.canBack}
      busy={flow.busy}
      onPrimary={() => void flow.primary()}
      onBack={flow.onBack}
      onClose={onClose}
    />
  );
}
