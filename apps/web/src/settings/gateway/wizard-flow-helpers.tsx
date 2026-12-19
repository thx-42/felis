import type { GatewayConnection, GatewayOverview } from "@felis/shared";
import type { TFunction } from "i18next";
import { useEffect, useRef, useState } from "react";
import type { People } from "../../manage/queries.ts";
import {
  useCreateGatewayConnection,
  useReconnectGatewayConnection,
  useUpdateGatewayConnection,
} from "./api.ts";
import { agentsOf, connectionLabel, networkName } from "./helpers.ts";
import { LinkStep } from "./link-step.tsx";
import type {
  WizardFlowProps,
  WizardForm,
  WizardFormState,
  WizardMutations,
  WizardPatch,
  WizardPhaseState,
  WizardRequest,
  WizardStep,
} from "./types.ts";
import { whatsappSteps } from "./whatsapp-wizard-step.tsx";
import {
  filterReconnectSteps,
  initialForm,
  restartsOnMount,
  stepReady,
} from "./wizard-model.ts";
import { buildNetworkSteps } from "./wizard-steps.tsx";

function composeSteps(args: {
  t: TFunction<"gateway">;
  workspaceId: string;
  request: WizardRequest;
  form: WizardForm;
  patch: WizardPatch;
  overview: GatewayOverview;
  people: People;
  agentName: string;
  created: GatewayConnection | undefined;
}): WizardStep[] {
  const { request, form, created, overview, t } = args;
  const ctx = {
    t: args.t,
    form,
    patch: args.patch,
    reconnect: request.reconnect,
    overview,
    people: args.people,
    agentName: args.agentName,
    vaultName: request.reconnect?.secretName ?? undefined,
  };
  const built =
    request.network === "whatsapp"
      ? whatsappSteps({ ...ctx, workspaceId: args.workspaceId, created })
      : buildNetworkSteps(request.network, ctx);
  const setup = request.reconnect
    ? filterReconnectSteps(request.network, form.waMode, built)
    : built;
  const isAgentBeta = request.network === "whatsapp" && form.waMode === "agent";
  if (request.reconnect !== undefined || isAgentBeta) return setup;
  const current = created
    ? (overview.connections.find((one) => one.id === created.id) ?? created)
    : undefined;
  const label = current
    ? connectionLabel(current, overview.connections)
    : networkName(request.network);
  return [
    ...setup,
    {
      id: "link",
      title: t("pairing.title", { label }),
      content: current ? (
        <LinkStep
          workspaceId={args.workspaceId}
          connection={current}
          overview={overview}
        />
      ) : null,
    },
  ];
}

function successMessage(
  t: TFunction<"gateway">,
  request: WizardRequest,
  isAgentBeta: boolean,
  agentName: string,
): string {
  if (request.reconnect) {
    return t("wizard.reconnectedDone", { name: request.reconnect.name });
  }
  if (isAgentBeta) {
    return t("wizard.whatsappAgentDone", { agent: agentName });
  }
  return t("wizard.connectedDone", {
    network: networkName(request.network),
    agent: agentName,
  });
}

function primaryLabelFor(
  t: TFunction<"gateway">,
  last: boolean,
  reconnect: boolean,
  stepId: WizardStep["id"] | undefined,
  isAgentBeta: boolean,
): string {
  if (!last) return t("wizard.continue");
  if (reconnect) return t("wizard.reconnectDone");
  if (stepId === "link") return t("wizard.sentCode");
  if (isAgentBeta) return t("wizard.connect");
  return t("wizard.continue");
}

export function useWizardForm(
  request: WizardRequest,
  overview: GatewayOverview,
  people: People,
): WizardFormState {
  const agents = agentsOf(people);
  const [form, setForm] = useState(() =>
    initialForm(request, overview, agents),
  );
  const patch = (next: Partial<WizardForm>) =>
    setForm((current) => ({ ...current, ...next }));
  return { form, patch, agents };
}

export function useWizardPhase(request: WizardRequest): WizardPhaseState {
  const [stepIndex, setStepIndex] = useState(0);
  const [created, setCreated] = useState<GatewayConnection | undefined>(
    request.reconnect,
  );
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState<unknown>(undefined);
  return {
    stepIndex,
    setStepIndex,
    created,
    setCreated,
    finished,
    setFinished,
    error,
    setError,
  };
}

export function useWizardMutations(workspaceId: string): WizardMutations {
  const create = useCreateGatewayConnection(workspaceId);
  const update = useUpdateGatewayConnection(workspaceId);
  const restart = useReconnectGatewayConnection(workspaceId);
  return { create, update, restart };
}

export function useWizardSteps(
  props: WizardFlowProps,
  t: TFunction<"gateway">,
  formState: WizardFormState,
  created: GatewayConnection | undefined,
) {
  const { request, people, overview, workspaceId } = props;
  const { form, patch } = formState;
  const network = request.network;
  const agentName =
    people.nameOf(form.agentMemberId) ||
    form.name.trim() ||
    networkName(network);
  const steps = composeSteps({
    t,
    workspaceId,
    request,
    form,
    patch,
    overview,
    people,
    agentName,
    created,
  });
  const isAgentBeta = network === "whatsapp" && form.waMode === "agent";
  return { steps, isAgentBeta, agentName };
}

export function useWizardEffects(
  props: WizardFlowProps,
  form: WizardForm,
  phase: WizardPhaseState,
  stepId: WizardStep["id"] | undefined,
  startRestart: (
    id: string,
    options: { onError: (error: unknown) => void },
  ) => void,
) {
  const { request, overview } = props;
  const { created, finished, setError, setFinished } = phase;
  const shouldRestart = restartsOnMount(request, form.waMode);
  const reconnectId = request.reconnect?.id;
  const started = useRef(false);
  useEffect(() => {
    if (!shouldRestart || reconnectId === undefined || started.current) return;
    started.current = true;
    startRestart(reconnectId, { onError: setError });
  }, [shouldRestart, reconnectId, startRestart, setError]);
  const current = created
    ? (overview.connections.find((one) => one.id === created.id) ?? created)
    : undefined;
  const linked =
    current?.links.some((link) => link.memberId === overview.selfMemberId) ??
    false;
  useEffect(() => {
    if (!finished && stepId === "link" && linked) setFinished(true);
  }, [finished, stepId, linked, setFinished]);
}

type StepsData = ReturnType<typeof useWizardSteps>;

export function wizardView(
  props: WizardFlowProps,
  t: TFunction<"gateway">,
  formState: WizardFormState,
  phase: WizardPhaseState,
  mutations: WizardMutations,
  stepsData: StepsData,
  primary: () => void,
) {
  const { request, overview } = props;
  const { form, patch, agents } = formState;
  const { steps, isAgentBeta, agentName } = stepsData;
  const { stepIndex, finished, error } = phase;
  const { create, update, restart } = mutations;
  const network = request.network;
  const reconnect = request.reconnect;
  const step = steps[stepIndex];
  return {
    network,
    form,
    patch,
    agents,
    steps,
    stepIndex,
    finished,
    busy: create.isPending || update.isPending || restart.isPending,
    failure: error ?? create.error ?? update.error ?? restart.error,
    canSubmit: step ? stepReady(step.id, form, reconnect, network) : false,
    canBack:
      stepIndex > 0 &&
      step?.id !== "link" &&
      (reconnect !== undefined || phase.created === undefined),
    primaryLabel: primaryLabelFor(
      t,
      stepIndex === steps.length - 1,
      reconnect !== undefined,
      step?.id,
      isAgentBeta,
    ),
    primary,
    onBack: () => phase.setStepIndex(Math.max(0, stepIndex - 1)),
    sameNetworkCount: overview.connections.filter(
      (one) => one.network === network,
    ).length,
    needs: [
      t(`networks.${network}.need.need1`),
      t(`networks.${network}.need.need2`),
    ],
    successText: successMessage(t, request, isAgentBeta, agentName),
  };
}
