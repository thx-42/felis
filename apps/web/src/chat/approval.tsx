import {
  isComputerToolName,
  isMcpToolName,
  type ToolCall,
  type ToolDecision,
} from "@felis/shared";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Dither, IconTile } from "../kit/bits.tsx";
import { skin } from "../kit/hue.ts";
import { shortcutLabel } from "../shell/shortcut.ts";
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
    <div className="grid gap-[5px] mt-2 text-sm text-ink-2">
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
  const doubted = call.guard !== undefined;
  return (
    <>
      <div className="m-two">
        <button
          type="button"
          className="m-bt"
          disabled={busy}
          onClick={() => void decide("deny")}
        >
          {t("approval.deny")}
        </button>
        <button
          type="button"
          className={doubted ? "m-bt" : "m-bt m-go"}
          disabled={busy}
          onClick={() => void decide("allow")}
        >
          {t(doubted ? "approval.anyway" : "approval.allow")}
          {doubted ? null : (
            <span className="kbd" aria-hidden="true">
              {shortcutLabel("↵")}
            </span>
          )}
        </button>
      </div>
      {/* A doubt of the guard is judged each time: "always" is not offered. */}
      {always && !doubted ? (
        <button
          type="button"
          className="m-skp"
          disabled={busy}
          onClick={() => void decide("always")}
        >
          {t(
            isMcpToolName(call.toolName)
              ? "approval.alwaysTool"
              : "approval.always",
          )}
        </button>
      ) : null}
    </>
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
      return <p className="mt-2 text-sm text-ok">{t("approval.roleNoted")}</p>;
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
  const role = call.role;
  const allowed =
    role === undefined ||
    (role.deciders.includes(selfMemberId) &&
      !role.voted.includes(selfMemberId));
  async function decide(decision: ToolDecision["decision"]) {
    setBusy(true);
    try {
      await onDecide(decision);
    } finally {
      setBusy(false);
    }
  }
  // One the guard doubts is read first: only its button allows it.
  const quick = allowed && call.guard === undefined;
  useEffect(() => {
    if (!quick) return;
    const onKey = (event: KeyboardEvent) => {
      if (
        (!event.metaKey && !event.ctrlKey) ||
        event.altKey ||
        event.key !== "Enter" ||
        event.defaultPrevented ||
        document.querySelector("dialog[open]") !== null ||
        busy
      ) {
        return;
      }
      event.preventDefault();
      setBusy(true);
      void onDecide("allow").finally(() => setBusy(false));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [quick, busy, onDecide]);
  return (
    <section
      aria-label={t("approval.label")}
      className="m-crd m-cd8 m-apr"
      style={skin({ h: call.guard === undefined ? undefined : 40 })}
    >
      <Dither />
      <div className="m-flx">
        <IconTile name="hand" />
        <h3 className="m-gr">
          {isComputerToolName(call.toolName)
            ? t(`approval.ask.${call.toolName}`, { name: agentName })
            : t("approval.ask.mcp", { name: agentName, tool: toolLabel(call) })}
        </h3>
      </div>

      {call.guard === undefined ? null : (
        <div className="grid gap-[5px] rounded-lg bg-warn/10 p-[13px] text-sm text-warn">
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
        <div className="grid gap-[5px] text-sm">
          <p>{t("approval.serverAsks")}</p>
          <p className="text-ink-3 max-h-32 overflow-auto whitespace-pre-wrap">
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
