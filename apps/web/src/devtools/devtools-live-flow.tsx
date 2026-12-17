import {
  type LiveBlock,
  type LivePhase,
  type LiveRun,
  type Locale,
  z,
} from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { api } from "../lib/api.ts";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { elapsedSeconds, phaseKey } from "./live-model.ts";
import { typeColors } from "./trace-model.ts";

const stopIcon = "M7 7h10v10H7z";
const pinIcon = "M12 5v14M5 12l7 7 7-7";
type BadgeType = "REQUEST" | "THINK" | "RESPONSE" | "CALL" | "RESULT";

function agentHandle(agent: string): string {
  return agent.startsWith("@") ? agent : `@${agent}`;
}

function LiveBadge({ type }: { type: BadgeType }) {
  const color = typeColors[type];
  return (
    <span
      className="inline-flex w-[68px] flex-none justify-center rounded-[4px] border px-1 py-1 font-mono text-[10px] font-medium uppercase leading-none tracking-wider"
      style={{
        color,
        borderColor: `color-mix(in srgb, ${color} 38%, transparent)`,
        backgroundColor: `color-mix(in srgb, ${color} 9%, transparent)`,
      }}
    >
      {type}
    </span>
  );
}

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="size-3 flex-none animate-spin rounded-full border-2 border-line-2"
      style={{ borderTopColor: "var(--c-call)" }}
    />
  );
}

function Caret() {
  return (
    <span
      aria-hidden="true"
      className="ml-px inline-block h-[15px] w-[7px] animate-pulse bg-ink align-[-2px]"
    />
  );
}

function PhasePill({ phase, color }: { phase: LivePhase; color: string }) {
  const { t } = useTranslation("devtools");
  return (
    <span className="inline-flex flex-none items-center gap-1.5 rounded-full border border-line-2 bg-surface px-2.5 py-1 text-[12.5px] text-ink-2">
      <i
        aria-hidden="true"
        className="size-1.5 animate-pulse rounded-full"
        style={{ background: color }}
      />
      {t(`live.phases.${phase}`)}
    </span>
  );
}

function BlockHeader({
  type,
  label,
  note,
}: {
  type: BadgeType;
  label: string;
  note?: string | undefined;
}) {
  return (
    <div className="flex items-center gap-2 border-b border-line px-3 py-1.5 text-xs text-ink-3">
      <LiveBadge type={type} />
      <span className="truncate">{label}</span>
      {note === undefined ? null : (
        <span className="ml-auto flex-none">{note}</span>
      )}
    </div>
  );
}

function Block({ block, caret }: { block: LiveBlock; caret: boolean }) {
  const { t } = useTranslation("devtools");
  const body =
    block.kind === "think"
      ? "whitespace-pre-wrap break-words p-3 text-[13.5px] leading-[1.6] italic text-ink-3"
      : block.kind === "text"
        ? "whitespace-pre-wrap break-words p-3 text-[13.5px] leading-[1.6] text-ink"
        : "whitespace-pre-wrap break-words p-3 font-mono text-[12.5px] leading-[1.55] text-ink-2";
  const type =
    block.kind === "think"
      ? "THINK"
      : block.kind === "text"
        ? "RESPONSE"
        : "CALL";
  const label =
    block.kind === "think"
      ? t("titles.think")
      : block.kind === "text"
        ? t("titles.response")
        : block.tool;
  const note =
    block.kind === "call"
      ? block.done
        ? t("live.argsComplete")
        : t("live.writingArgs")
      : undefined;
  return (
    <article className="flex-none overflow-hidden rounded-[var(--r)] border border-line bg-surface">
      <BlockHeader type={type} label={label} note={note} />
      <div className={body}>
        {block.kind === "call" ? block.input : block.text}
        {caret ? <Caret /> : null}
      </div>
    </article>
  );
}

function WaitingBlock({
  run,
  now,
  locale,
}: {
  run: LiveRun;
  now: number;
  locale: Locale;
}) {
  const { t } = useTranslation("devtools");
  return (
    <div className="flex flex-none items-center gap-2 rounded-[var(--r)] border border-line bg-surface px-3 py-2.5">
      <LiveBadge type="REQUEST" />
      <Spinner />
      <span className="text-[13.5px] text-ink-2">{t("live.waiting")}</span>
      <span className="ml-auto font-mono text-[11.5px] text-ink-3 tabular-nums">
        {elapsedSeconds(run.stepStartedAt, now, locale)}
      </span>
    </div>
  );
}

function ToolBlock({
  tool,
  now,
  locale,
}: {
  tool: NonNullable<LiveRun["tool"]>;
  now: number;
  locale: Locale;
}) {
  const { t } = useTranslation("devtools");
  return (
    <div className="flex flex-none items-center gap-2 rounded-[var(--r)] border border-line bg-surface px-3 py-2.5">
      <LiveBadge type="RESULT" />
      <Spinner />
      <span className="text-[13.5px] text-ink-2">
        {t("live.toolRunning", { tool: tool.name })}
      </span>
      <span className="ml-auto font-mono text-[11.5px] text-ink-3 tabular-nums">
        {elapsedSeconds(tool.startedAt, now, locale)}
      </span>
    </div>
  );
}

function StreamBlocks({
  blocks,
  phase,
}: {
  blocks: readonly LiveBlock[];
  phase: LivePhase;
}) {
  const counts = new Map<string, number>();
  const items = blocks.map((block) => {
    const base = block.kind === "call" ? `call-${block.tool}` : block.kind;
    const count = counts.get(base) ?? 0;
    counts.set(base, count + 1);
    return { key: `${base}-${count}`, block };
  });
  const last = blocks.at(-1);
  return (
    <>
      {items.map((item) => (
        <Block
          key={item.key}
          block={item.block}
          caret={item.block === last && phase !== "tool"}
        />
      ))}
    </>
  );
}

function DevtoolsStream({ run, now }: { run: LiveRun; now: number }) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const ref = useRef<HTMLDivElement>(null);
  const [follow, setFollow] = useState(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: every snapshot scrolls while the reader follows the bottom.
  useEffect(() => {
    const element = ref.current;
    if (element === null || !follow) return;
    element.scrollTop = element.scrollHeight;
  }, [run, follow]);
  function onScroll(): void {
    const element = ref.current;
    if (element === null) return;
    const atBottom =
      element.scrollHeight - element.scrollTop - element.clientHeight <= 24;
    setFollow(atBottom);
  }
  return (
    <div
      ref={ref}
      onScroll={onScroll}
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-4"
    >
      <div className="flex flex-none items-center gap-2.5 text-[11.5px] text-ink-3">
        <span className="h-px flex-1 bg-line" />
        <span>
          {t("titles.request", { index: run.step, model: run.model })}
        </span>
        <span className="h-px flex-1 bg-line" />
      </div>
      {run.phase === "waiting" ? (
        <WaitingBlock run={run} now={now} locale={locale} />
      ) : null}
      <StreamBlocks blocks={run.blocks} phase={run.phase} />
      {run.tool === null ? null : (
        <ToolBlock tool={run.tool} now={now} locale={locale} />
      )}
    </div>
  );
}

export function DevtoolsLiveFlow({ run, now }: { run: LiveRun; now: number }) {
  const { t } = useTranslation("devtools");
  const stop = useMutation({
    mutationFn: (runId: string) =>
      api(`/api/runs/${encodeURIComponent(runId)}/cancel`, z.unknown(), {
        body: {},
      }),
  });
  const phase = phaseKey(run);
  const phaseColor =
    phase === "waiting"
      ? "var(--warn)"
      : phase === "tool"
        ? "var(--c-call)"
        : "var(--accent)";
  return (
    <section className="flex min-h-0 min-w-0 flex-col bg-bg">
      <header className="flex flex-none items-center gap-2.5 border-b border-line px-4 py-3">
        <span className="flex-none text-[14.5px] font-semibold">
          {agentHandle(run.agent)}
        </span>
        <span className="min-w-0 truncate text-xs text-ink-3">
          {run.model} · {run.title}
          {run.channel === null ? null : ` · #${run.channel}`}
        </span>
        <span className="flex-1" />
        {stop.error === null ? null : (
          <span role="alert" className="truncate text-xs text-danger">
            {stop.error.message}
          </span>
        )}
        <PhasePill phase={phase} color={phaseColor} />
        {run.canStop ? (
          <Button
            variant="danger"
            size="sm"
            disabled={stop.isPending}
            onClick={() => stop.mutate(run.runId)}
          >
            <LineIcon d={stopIcon} className="size-4 flex-none" />
            {t("live.stop")}
          </Button>
        ) : null}
      </header>
      <DevtoolsStream run={run} now={now} />
      <footer className="flex flex-none items-center gap-2 border-t border-line px-4 py-2 text-xs text-ink-3">
        <LineIcon d={pinIcon} className="size-4 flex-none" />
        <span>{t("live.follow")}</span>
        <span className="flex-1" />
        <span className="truncate">{t("live.historyNote")}</span>
      </footer>
    </section>
  );
}
