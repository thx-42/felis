import type { SidebarMember, WorkflowGraph, WorkflowNode } from "@felis/shared";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { hueFor } from "../kit/hash-hue.ts";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import { Face } from "../shell/faces.tsx";
import { WithFaces } from "../shell/with-faces.tsx";
import type { StepState } from "./flow-model.ts";
import { updateNode } from "./graph-edit.ts";
import {
  familyHue,
  isTriggerNode,
  memberForAgent,
  primaryAgentHandle,
  type TriggerNode,
} from "./phrase-text.ts";
import { StepMark } from "./step-mark.tsx";
import { useStepWords } from "./step-words.ts";
import { TriggerPhrase } from "./trigger-phrase.tsx";

function stepWordClass(
  selected: boolean,
  state: StepState | undefined,
): string {
  return cn(
    "m-wd wf-step-word",
    selected && "m-on",
    (state === "done" || state === "running") && "m-lit2",
    (state === "skipped" || state === "failed") && "m-off",
    state === "failed" && "wf-fail",
  );
}

function PhraseTriggers({
  graph,
  triggers,
  states,
  onChange,
}: {
  graph: WorkflowGraph;
  triggers: readonly TriggerNode[];
  states: Record<string, StepState> | undefined;
  onChange: (graph: WorkflowGraph) => void;
}) {
  const { t } = useTranslation("workflows");
  return (
    <>
      {triggers.map((node, index) => (
        <Fragment key={node.id}>
          {index > 0 ? (
            <span className="wf-sep"> {t("phrase.or")} </span>
          ) : null}
          <TriggerPhrase
            node={node}
            variant="bubble"
            state={states?.[node.id]}
            onChange={(config) =>
              onChange(updateNode(graph, node.id, { config }))
            }
          />
        </Fragment>
      ))}
      {triggers.length === 0 ? <span>{t("phrase.noTrigger")}</span> : null}
    </>
  );
}

/** Inside the sentence, a step's name goes on in small letters. */
function spoken(text: string): string {
  return /^\p{Lu}\p{Ll}/u.test(text)
    ? text.charAt(0).toLocaleLowerCase() + text.slice(1)
    : text;
}

function PhraseSteps({
  steps,
  agent,
  members,
  states,
  selectedNodeId,
  onEditNode,
}: {
  steps: readonly Exclude<WorkflowNode, TriggerNode>[];
  /** Who the sentence is about. */
  agent: string | undefined;
  members: readonly SidebarMember[];
  states: Record<string, StepState> | undefined;
  selectedNodeId: string | undefined;
  onEditNode: (id: string) => void;
}) {
  const { t } = useTranslation("workflows");
  const wordsOf = useStepWords(agent);
  return (
    <>
      {steps.map((node, index) => (
        <Fragment key={node.id}>
          <button
            type="button"
            className={stepWordClass(
              selectedNodeId === node.id,
              states?.[node.id],
            )}
            style={skin({ h: familyHue(node.type) })}
            aria-pressed={selectedNodeId === node.id}
            onClick={() => onEditNode(node.id)}
          >
            <WithFaces members={members}>{spoken(wordsOf(node))}</WithFaces>
            <StepMark node={node} />
          </button>
          {index < steps.length - 1 ? (
            <span>{t("phrase.then")}</span>
          ) : (
            <span>.</span>
          )}
        </Fragment>
      ))}
    </>
  );
}

/** The automation as a sentence: its trigger and steps, each word opening its settings. */
export function WorkflowPhrase({
  graph,
  members,
  states,
  onChange,
  onEditNode,
  selectedNodeId,
  say,
}: {
  graph: WorkflowGraph;
  members: readonly SidebarMember[];
  states: Record<string, StepState> | undefined;
  onChange: (graph: WorkflowGraph) => void;
  onEditNode: (id: string) => void;
  selectedNodeId: string | undefined;
  say: string | undefined;
}) {
  const triggers = graph.nodes.filter(isTriggerNode);
  const steps = graph.nodes.filter((node) => !isTriggerNode(node));
  const agent = primaryAgentHandle(graph);
  const member = memberForAgent(members, agent);
  const hue = member?.appearance?.hue ?? hueFor(member?.id ?? "workflow");
  return (
    <div className="m-mid2 wf-mid" style={skin({ h: hue })}>
      <div className="wf-phrase-wrap">
        {member === undefined ? null : (
          <span className="m-wk m-lf wf-wk" aria-hidden="true">
            <Face
              who={{
                handle: member.handle,
                name: member.displayName,
                appearance: member.appearance,
                avatarUrl: member.avatarUrl,
              }}
              size={54}
            />
            {say === undefined ? null : <span>{say}</span>}
          </span>
        )}
        <div className="m-phr wf-phrase">
          <PhraseTriggers
            graph={graph}
            triggers={triggers}
            states={states}
            onChange={onChange}
          />
          {triggers.length > 0 && steps.length === 0 ? <span>.</span> : null}
          {steps.length === 0 ? null : (
            <>
              <span>, </span>
              {member === undefined ? null : (
                <span className="wf-who">
                  <WithFaces members={[member]}>
                    {member.displayName}
                  </WithFaces>{" "}
                </span>
              )}
            </>
          )}
          <PhraseSteps
            steps={steps}
            agent={agent}
            members={members}
            states={states}
            selectedNodeId={selectedNodeId}
            onEditNode={onEditNode}
          />
        </div>
      </div>
    </div>
  );
}
