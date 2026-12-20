import {
  isComputerToolName,
  isMcpToolName,
  type ToolCall,
  type ToolDecision,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { ToolArguments } from "./tool-arguments.tsx";
import { toolView } from "./tool-view.ts";

function toolLabel(call: ToolCall) {
  const view = toolView(call);
  const provider = view.provider?.title;
  return provider && provider.toLowerCase() !== view.name.toLowerCase()
    ? `${provider} · ${view.name}`
    : view.name;
}

type Role = NonNullable<ToolCall["role"]>;
type Decide = (decision: ToolDecision["decision"]) => Promise<void>;

function RoleWaiting({ role }: { role: Role }) {
  const { t } = useTranslation("chat");
  return (
    <div className="grid gap-1 border-t border-line pt-3 text-sm text-ink-2">
      <p>{t("approval.roleAsked")}</p>
      {role.mode === "all" ? (
        <p>
          {t("approval.roleYes", {
            yes: role.yes,
            total: role.deciders.length,
          })}
        </p>
      ) : null}
    </div>
  );
}

function DecisionButtons({
  call,
  busy,
  decide,
  always,
}: {
  call: ToolCall;
  busy: boolean;
  decide: Decide;
  always: boolean;
}) {
  const { t } = useTranslation("chat");
  const deny = (
    <Button
      className="max-md:flex-1"
      variant={call.guard === undefined ? "secondary" : "primary"}
      disabled={busy}
      onClick={() => void decide("deny")}
    >
      {t("approval.deny")}
    </Button>
  );
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
      {call.guard !== undefined && deny}
      <Button
        className="max-md:flex-1"
        variant={call.guard === undefined ? "accent" : "secondary"}
        disabled={busy}
        onClick={() => void decide("allow")}
      >
        {t(call.guard === undefined ? "approval.allow" : "approval.anyway")}
      </Button>
      {call.guard === undefined && deny}

      {/* A doubt of the guard is judged each time: "always" is not offered. */}
      {always && call.guard === undefined ? (
        <Button
          className="md:ml-auto max-md:w-full text-ink-2 hover:text-ink"
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => void decide("always")}
        >
          {t(
            isMcpToolName(call.toolName)
              ? "approval.alwaysTool"
              : "approval.always",
          )}
        </Button>
      ) : null}
    </div>
  );
}

function ApprovalActions({
  call,
  selfMemberId,
  busy,
  decide,
}: {
  call: ToolCall;
  selfMemberId: string;
  busy: boolean;
  decide: Decide;
}) {
  const { t } = useTranslation("chat");
  const role = call.role;
  if (role !== undefined) {
    if (!role.deciders.includes(selfMemberId)) {
      return <RoleWaiting role={role} />;
    }
    if (role.voted.includes(selfMemberId)) {
      return (
        <p className="border-t border-line pt-3 text-sm text-ok">
          {t("approval.roleNoted")}
        </p>
      );
    }
  }
  return (
    <DecisionButtons
      call={call}
      busy={busy}
      decide={decide}
      always={role === undefined}
    />
  );
}

/** A call waiting for a human, docked on the input that can say why not. */
export function Approval({
  call,
  agentName,
  selfMemberId,
  onDecide,
}: {
  call: ToolCall;
  agentName: string;
  selfMemberId: string;
  onDecide: Decide;
}) {
  const { t } = useTranslation("chat");
  const [busy, setBusy] = useState(false);
  async function decide(decision: ToolDecision["decision"]) {
    setBusy(true);
    try {
      await onDecide(decision);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      aria-label={t("approval.label")}
      className={cn(
        "mb-1 grid grid-cols-1 gap-3 rounded-lg border p-3 md:p-4",
        call.guard === undefined
          ? "border-line-2 bg-surface"
          : "border-warn/45 bg-warn/5",
      )}
    >
      <p className="flex items-center gap-2 text-sm font-semibold wrap-anywhere">
        <span className="dot warn" aria-hidden="true" />
        {isComputerToolName(call.toolName)
          ? t(`approval.ask.${call.toolName}`, { name: agentName })
          : t("approval.ask.mcp", { name: agentName, tool: toolLabel(call) })}
      </p>

      {call.guard === undefined ? null : (
        <div className="grid gap-1 rounded-lg bg-warn/10 p-3 text-sm text-warn">
          <p className="font-semibold">{t("approval.guardDoubts")}</p>
          <p className="max-h-32 overflow-auto whitespace-pre-wrap wrap-anywhere text-ink-2">
            {call.guard}
          </p>
        </div>
      )}
      <div className="grid min-w-0 gap-2">
        {isMcpToolName(call.toolName) &&
        !call.guard &&
        Object.keys(call.input ?? {}).length ? (
          <details className="text-sm text-ink-2">
            <summary className="cursor-pointer py-2 hover:text-ink max-md:min-h-11">
              {t("approval.parameters")}
            </summary>
            <ToolArguments call={call} />
          </details>
        ) : (
          <ToolArguments call={call} />
        )}
      </div>
      {call.confirmation === undefined ? null : (
        <div className="grid gap-1 text-sm">
          <p>{t("approval.serverAsks")}</p>
          <p className="t3 max-h-32 overflow-auto whitespace-pre-wrap">
            {call.confirmation}
          </p>
        </div>
      )}
      <ApprovalActions
        call={call}
        selfMemberId={selfMemberId}
        busy={busy}
        decide={decide}
      />
    </section>
  );
}
