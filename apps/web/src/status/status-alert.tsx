import type { AgentSummary, HealthItem } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { ApiError } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { shortCode } from "./codes.ts";
import { type Tone, toneOf, worstItems } from "./format.ts";
import { ItemTile } from "./item-tile.tsx";
import { useAskPersonal, useHealth, usePersonalAgent } from "./queries.ts";
import "./status.css";

const warnIcon = "M12 4l9 16H3zM12 10v4M12 17h.01";

function ProblemLink({
  item,
  workspaceId,
  onClose,
}: {
  item: HealthItem;
  workspaceId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("status");
  return (
    <Link
      to="/w/$workspaceId/status"
      params={{ workspaceId }}
      search={{ open: item.id }}
      onClick={onClose}
      className="flex w-full items-start gap-3 rounded-[10px] p-2.5 text-left text-ink hover:bg-hover"
    >
      <ItemTile item={item} size={30} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <b className="truncate font-medium">{item.name}</b>
        <span className="line-clamp-2 text-[13px] text-ink-3">
          {shortCode(t, item.code)}
        </span>
      </span>
      <span
        aria-hidden="true"
        className={cn("dot mt-1.5", item.status === "err" ? "err" : "warn")}
      />
    </Link>
  );
}

function AlertPopover({
  workspaceId,
  title,
  problems,
  agent,
  asking,
  error,
  onAsk,
  onClose,
}: {
  workspaceId: string;
  title: string;
  problems: readonly HealthItem[];
  agent: AgentSummary | undefined;
  asking: boolean;
  error: string | undefined;
  onAsk: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("status");
  return (
    <div
      role="dialog"
      aria-label={t("alert.popoverLabel")}
      className="pop absolute bottom-0 left-full z-40 ml-3 flex w-[min(380px,calc(100vw-96px))] flex-col gap-0.5 p-2"
    >
      <div className="flex items-center gap-2.5 px-2.5 pt-2 pb-2.5">
        <b className="text-[15px] font-semibold">{title}</b>
        <span className="flex-1" />
        <button
          type="button"
          className="icon-btn"
          aria-label={t("alert.close")}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>
      {problems.map((item) => (
        <ProblemLink
          key={item.id}
          item={item}
          workspaceId={workspaceId}
          onClose={onClose}
        />
      ))}
      {error === undefined ? null : (
        <p role="alert" className="px-2.5 pb-1 text-xs text-danger">
          {error}
        </p>
      )}
      <div className="mt-1.5 flex flex-wrap items-center gap-2 border-t border-line px-2.5 pt-2.5 pb-1.5">
        <Link
          to="/w/$workspaceId/status"
          params={{ workspaceId }}
          onClick={onClose}
          className="btn btn-sm no-underline"
        >
          {t("alert.viewAll")}
        </Link>
        <span className="flex-1" />
        {agent === undefined ? null : (
          <Button variant="accent" size="sm" disabled={asking} onClick={onAsk}>
            <CatAvatar
              seed={agent.name}
              kind="agent"
              appearance={agent.appearance}
              size={18}
            />
            {t("alert.ask", { name: agent.name })}
          </Button>
        )}
      </div>
    </div>
  );
}

/** The rail's problem light, above the profile: red on errors, amber on warnings. */
export function StatusAlert({
  workspaceId,
}: {
  workspaceId: string | undefined;
}) {
  const { t } = useTranslation("status");
  const health = useHealth(workspaceId);
  const agent = usePersonalAgent();
  const ask = useAskPersonal();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function down(event: PointerEvent) {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    }
    function key(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  const items = health.data?.items ?? [];
  const tone = toneOf(items);
  if (workspaceId === undefined || tone === "ok") return null;
  const problems = worstItems(items);
  if (problems.length === 0) return null;
  const title = t(
    tone === "err" ? "alert.summary.errors" : "alert.summary.warnings",
    { count: problems.length },
  );
  const error =
    ask.error === null
      ? undefined
      : ask.error instanceof ApiError
        ? ask.error.message
        : t("ask.failed");
  const askAll = () => {
    if (agent === undefined) return;
    ask.mutate(
      { agent, bodyMd: t("ask.all") },
      { onSuccess: () => setOpen(false) },
    );
  };
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        className={cn("status-alert", tone === "warn" && "warn")}
        data-tone={tone as Tone}
        aria-label={title}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((wasOpen) => !wasOpen)}
      >
        <LineIcon d={warnIcon} className="size-5" />
        <span className="status-count">{problems.length}</span>
      </button>
      {open ? (
        <AlertPopover
          workspaceId={workspaceId}
          title={title}
          problems={problems}
          agent={agent}
          asking={ask.isPending}
          error={error}
          onAsk={askAll}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
}
