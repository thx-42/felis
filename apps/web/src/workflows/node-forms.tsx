import type { WorkflowNode, WorkflowNodeType } from "@felis/shared";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";
import {
  BashForm,
  HttpForm,
  McpForm,
  ReadFileForm,
} from "./node-forms-action.tsx";
import { AgentForm, QuarantineForm } from "./node-forms-ai.tsx";
import {
  type FocusBinding,
  type RoomOption,
  useFocusedField,
} from "./node-forms-fields.tsx";
import { IfForm, WaitForm } from "./node-forms-logic.tsx";
import {
  CalendarEventForm,
  MessageForm,
  NotifyForm,
} from "./node-forms-output.tsx";
import {
  CalendarForm,
  MailForm,
  ManualForm,
  ScheduleForm,
  WebhookForm,
} from "./node-forms-trigger.tsx";
import { ReferenceChips } from "./reference-chips.tsx";
import type { UpstreamField } from "./upstream.ts";

export type { RoomOption } from "./node-forms-fields.tsx";

const referenceTypes: readonly WorkflowNodeType[] = [
  "bash",
  "http",
  "read_file",
  "if",
  "agent",
  "message",
  "notify",
  "calendar_event",
];

type Shared = {
  agents: readonly string[];
  humans: readonly string[];
  rooms: readonly RoomOption[];
};
type Emit = (config: WorkflowNode["config"]) => void;
type TriggerNode = Extract<
  WorkflowNode,
  { type: "schedule" | "mail" | "webhook" | "calendar" | "manual" }
>;
type ActionNode = Extract<
  WorkflowNode,
  { type: "bash" | "http" | "mcp" | "read_file" }
>;
type LogicNode = Extract<WorkflowNode, { type: "if" | "wait" }>;
type AiNode = Extract<WorkflowNode, { type: "agent" | "quarantine" }>;
type OutputNode = Extract<
  WorkflowNode,
  { type: "message" | "notify" | "calendar_event" }
>;

function triggerBody(node: TriggerNode, onChange: Emit): JSX.Element {
  switch (node.type) {
    case "schedule":
      return <ScheduleForm config={node.config} onChange={onChange} />;
    case "mail":
      return <MailForm config={node.config} onChange={onChange} />;
    case "webhook":
      return <WebhookForm config={node.config} onChange={onChange} />;
    case "calendar":
      return <CalendarForm config={node.config} onChange={onChange} />;
    case "manual":
      return <ManualForm />;
  }
}

function actionBody(
  node: ActionNode,
  onChange: Emit,
  register: FocusBinding,
): JSX.Element {
  switch (node.type) {
    case "bash":
      return (
        <BashForm
          config={node.config}
          onChange={onChange}
          register={register}
        />
      );
    case "http":
      return (
        <HttpForm
          config={node.config}
          onChange={onChange}
          register={register}
        />
      );
    case "mcp":
      return <McpForm config={node.config} onChange={onChange} />;
    case "read_file":
      return (
        <ReadFileForm
          config={node.config}
          onChange={onChange}
          register={register}
        />
      );
  }
}

function logicBody(
  node: LogicNode,
  onChange: Emit,
  register: FocusBinding,
  agents: readonly string[],
): JSX.Element {
  switch (node.type) {
    case "if":
      return (
        <IfForm
          config={node.config}
          onChange={onChange}
          register={register}
          agents={agents}
        />
      );
    case "wait":
      return <WaitForm config={node.config} onChange={onChange} />;
  }
}

function aiBody(
  node: AiNode,
  shared: Shared,
  onChange: Emit,
  register: FocusBinding,
): JSX.Element {
  switch (node.type) {
    case "agent":
      return (
        <AgentForm
          config={node.config}
          onChange={onChange}
          register={register}
          agents={shared.agents}
        />
      );
    case "quarantine":
      return (
        <QuarantineForm
          config={node.config}
          onChange={onChange}
          agents={shared.agents}
        />
      );
  }
}

function outputBody(
  node: OutputNode,
  shared: Shared,
  onChange: Emit,
  register: FocusBinding,
): JSX.Element {
  switch (node.type) {
    case "message":
      return (
        <MessageForm
          config={node.config}
          onChange={onChange}
          register={register}
          agents={shared.agents}
          humans={shared.humans}
          rooms={shared.rooms}
        />
      );
    case "notify":
      return (
        <NotifyForm
          config={node.config}
          onChange={onChange}
          register={register}
          humans={shared.humans}
        />
      );
    case "calendar_event":
      return (
        <CalendarEventForm
          config={node.config}
          onChange={onChange}
          register={register}
        />
      );
  }
}

function formBody(
  node: WorkflowNode,
  shared: Shared,
  onChange: Emit,
  register: FocusBinding,
): JSX.Element {
  switch (node.type) {
    case "schedule":
    case "mail":
    case "webhook":
    case "calendar":
    case "manual":
      return triggerBody(node, onChange);
    case "bash":
    case "http":
    case "mcp":
    case "read_file":
      return actionBody(node, onChange, register);
    case "if":
    case "wait":
      return logicBody(node, onChange, register, shared.agents);
    case "agent":
    case "quarantine":
      return aiBody(node, shared, onChange, register);
    case "message":
    case "notify":
    case "calendar_event":
      return outputBody(node, shared, onChange, register);
  }
}

export type NodeFormProps = {
  node: WorkflowNode;
  upstream: readonly UpstreamField[];
  agents: readonly string[];
  humans: readonly string[];
  rooms: readonly RoomOption[];
  onChange: Emit;
};

/** The settings form of one node, with the fields it may read above it. */
export function NodeForm({
  node,
  upstream,
  agents,
  humans,
  rooms,
  onChange,
}: NodeFormProps): JSX.Element {
  const { t } = useTranslation("workflows");
  const { register, insert } = useFocusedField();
  const showsChips = upstream.length > 0 && referenceTypes.includes(node.type);

  return (
    <div className="grid min-w-0 gap-2">
      {showsChips ? (
        <div className="grid min-w-0 gap-1">
          <small className="text-xs text-ink-3">{t("forms.incoming")}</small>
          <ReferenceChips fields={upstream} onInsert={insert} />
        </div>
      ) : null}
      {formBody(node, { agents, humans, rooms }, onChange, register)}
    </div>
  );
}
