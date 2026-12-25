import type { Card, HandoverOutcome } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { GoalCardView } from "../goals/goal-card.tsx";
import { WorkflowCardView } from "../workflows/workflow-card.tsx";
import { AgentCardView } from "./agent-card.tsx";
import { FindingsCardView } from "./findings-card.tsx";
import { GatewayCardView } from "./gateway-card.tsx";
import { HandoverPanel } from "./handover-panel.tsx";
import { HtmlCardView } from "./html-card.tsx";
import { IdleReviewCardView } from "./idle-review-card.tsx";
import { McpCardView } from "./mcp-card.tsx";
import { NetworkCardView } from "./network-card.tsx";
import { PlaceCardView } from "./place-card.tsx";
import { ProjectCardView } from "./project-card.tsx";
import { ProposalForm } from "./proposal-form.tsx";
import { QuestionBlock } from "./question-block.tsx";
import { UiCardView } from "./ui-card.tsx";
import { WorkspaceCardView } from "./workspace-card.tsx";

export type CardContext = {
  agentId: string | undefined;
  /** Absent where a card cannot be answered. */
  workspaceId: string | undefined;
  authorMemberId: string;
  authorName: string;
  /** Only on the hand-over still waiting for its answer. */
  onHandover: ((outcome: HandoverOutcome) => Promise<void>) | undefined;
  currentHandle: string;
  messageId: string;
  onApplied: () => void;
};

function Handover({
  card,
  agentId,
  authorName,
  onHandover,
}: CardContext & { card: Extract<Card, { kind: "handover" }> }) {
  if (onHandover === undefined) return null;
  return (
    <HandoverPanel
      card={card}
      agentId={agentId}
      agentName={authorName}
      onAnswer={onHandover}
    />
  );
}

function ProfileProposal({
  card,
  context,
}: {
  card: Extract<Card, { kind: "profile" }>;
  context: CardContext;
}) {
  const { t } = useTranslation("chat");
  if (card.applied) {
    return (
      <p role="status" className="t3 mt-1 text-sm">
        {t("cardView.applied", { name: card.name, handle: card.handle })}
      </p>
    );
  }
  if (context.agentId === undefined) return null;
  return (
    <ProposalForm
      agentId={context.agentId}
      currentHandle={context.currentHandle}
      initial={card}
      messageId={context.messageId}
      onApplied={context.onApplied}
    />
  );
}

/** The cards that only mean something inside a workspace. */
function WorkspaceScopedCard({
  card,
  context,
}: {
  card: Extract<
    Card,
    {
      kind:
        | "mcp"
        | "gateway"
        | "local_network"
        | "project"
        | "agent"
        | "goal"
        | "workflow"
        | "findings";
    }
  >;
  context: CardContext;
}) {
  const { workspaceId, messageId } = context;
  if (workspaceId === undefined) return null;
  const shared = { workspaceId, messageId };
  if (card.kind === "mcp") {
    return (
      <McpCardView
        card={card}
        {...shared}
        agentMemberId={context.authorMemberId}
      />
    );
  }
  if (card.kind === "gateway") {
    return (
      <GatewayCardView card={card} {...shared} agentName={context.authorName} />
    );
  }
  if (card.kind === "local_network") {
    return (
      <NetworkCardView
        card={card}
        {...shared}
        agentId={context.agentId}
        agentName={context.authorName}
      />
    );
  }
  if (card.kind === "project") {
    return <ProjectCardView card={card} {...shared} />;
  }
  if (card.kind === "agent") {
    return (
      <AgentCardView
        card={card}
        {...shared}
        proposerAgentId={context.agentId}
      />
    );
  }
  if (card.kind === "findings") {
    return (
      <FindingsCardView
        card={card}
        workspaceId={workspaceId}
        onApplied={context.onApplied}
      />
    );
  }
  if (card.kind === "goal") {
    return <GoalCardView card={card} workspaceId={workspaceId} />;
  }
  return <WorkflowCardView card={card} workspaceId={workspaceId} />;
}

export function CardView({
  card,
  context,
}: {
  card: Card;
  context: CardContext;
}) {
  // The answers sit on the input: the message only shows the question.
  if (card.kind === "choices") return <QuestionBlock card={card} />;
  // The reason is the message's own text: the card is the screen and answers.
  if (card.kind === "handover") return <Handover card={card} {...context} />;
  if (card.kind === "place") {
    return <PlaceCardView card={card} workspaceId={context.workspaceId} />;
  }
  if (card.kind === "ui") {
    return <UiCardView card={card} messageId={context.messageId} />;
  }
  if (card.kind === "html") {
    return <HtmlCardView card={card} messageId={context.messageId} />;
  }
  if (
    card.kind === "mcp" ||
    card.kind === "gateway" ||
    card.kind === "local_network" ||
    card.kind === "project" ||
    card.kind === "agent" ||
    card.kind === "goal" ||
    card.kind === "workflow" ||
    card.kind === "findings"
  ) {
    return <WorkspaceScopedCard card={card} context={context} />;
  }
  if (card.kind === "workspace") {
    return <WorkspaceCardView card={card} messageId={context.messageId} />;
  }
  if (card.kind === "idle_review") {
    return (
      <IdleReviewCardView
        card={card}
        agentId={context.agentId}
        messageId={context.messageId}
        onApplied={context.onApplied}
      />
    );
  }
  return <ProfileProposal card={card} context={context} />;
}
