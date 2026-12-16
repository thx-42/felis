import { useTranslation } from "react-i18next";
import type { WizardFlowProps } from "./types.ts";
import { primaryStep } from "./wizard-actions.ts";
import {
  useWizardEffects,
  useWizardForm,
  useWizardMutations,
  useWizardPhase,
  useWizardSteps,
  wizardView,
} from "./wizard-flow-helpers.tsx";

export function useWizardFlow(props: WizardFlowProps) {
  const { t } = useTranslation("gateway");
  const formState = useWizardForm(props.request, props.overview, props.people);
  const phase = useWizardPhase(props.request);
  const mutations = useWizardMutations(props.workspaceId);
  const stepsData = useWizardSteps(props, t, formState, phase.created);
  const step = stepsData.steps[phase.stepIndex];
  useWizardEffects(
    props,
    formState.form,
    phase,
    step?.id,
    mutations.restart.mutate,
  );
  const primary = () =>
    primaryStep(
      props,
      formState.form,
      stepsData.steps,
      phase,
      stepsData.isAgentBeta,
      mutations,
    );
  return wizardView(props, t, formState, phase, mutations, stepsData, primary);
}
