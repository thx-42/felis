import { i18n } from "../../i18n/i18n.ts";
import type {
  WizardFlowProps,
  WizardForm,
  WizardMutations,
  WizardPhaseState,
  WizardStep,
} from "./types.ts";
import {
  buildCreateInput,
  buildUpdateInput,
  restartsOnMount,
} from "./wizard-model.ts";

async function finishReconnectStep(
  props: WizardFlowProps,
  form: WizardForm,
  phase: WizardPhaseState,
  mutations: WizardMutations,
) {
  const { request, onRefresh } = props;
  const connection = request.reconnect;
  if (!connection) return;
  if (restartsOnMount(request, form.waMode)) {
    await onRefresh();
    phase.setFinished(true);
    return;
  }
  const input = buildUpdateInput(form, connection);
  if (input.secrets === undefined && input.config === undefined) {
    await mutations.restart.mutateAsync(connection.id);
  } else {
    await mutations.update.mutateAsync({ id: connection.id, input });
  }
  phase.setFinished(true);
}

export async function primaryStep(
  props: WizardFlowProps,
  form: WizardForm,
  steps: WizardStep[],
  phase: WizardPhaseState,
  isAgentBeta: boolean,
  mutations: WizardMutations,
) {
  const { request } = props;
  const { stepIndex, setStepIndex, created, setCreated } = phase;
  phase.setError(undefined);
  const step = steps[stepIndex];
  if (!step) return;
  try {
    if (step.id === "link") {
      await props.onRefresh();
      return;
    }
    if (request.reconnect) {
      if (stepIndex < steps.length - 1) {
        setStepIndex(stepIndex + 1);
        return;
      }
      await finishReconnectStep(props, form, phase, mutations);
      return;
    }
    const network = request.network;
    if (isAgentBeta && step.id === "agentKey") {
      setCreated(
        await mutations.create.mutateAsync(buildCreateInput(network, form)),
      );
      phase.setFinished(true);
      return;
    }
    const next = steps[stepIndex + 1];
    const enteringAuth =
      network === "whatsapp" &&
      step.id === "method" &&
      (form.waMode === "phone" || form.waMode === "qr");
    if (network === "discord" && next?.id === "link") {
      const connection = created
        ? await mutations.update.mutateAsync({
            id: created.id,
            input: buildUpdateInput(form, created),
          })
        : await mutations.create.mutateAsync(buildCreateInput(network, form));
      setCreated(connection);
      if (connection.status !== "connected") {
        setStepIndex(steps.findIndex((item) => item.id === "token"));
        throw new Error(i18n.t("gateway:errors.discordOffline"));
      }
    } else if ((enteringAuth || next?.id === "link") && created === undefined) {
      setCreated(
        await mutations.create.mutateAsync(buildCreateInput(network, form)),
      );
    }
    if (next) setStepIndex(stepIndex + 1);
  } catch (caught) {
    phase.setError(caught);
  }
}
