import { type LiveBlock, type LiveRun, type Locale, z } from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { skin } from "../kit/hue.ts";
import { api } from "../lib/api.ts";
import { Face } from "../shell/faces.tsx";
import { DevtoolsLiveSide } from "./devtools-live-side.tsx";
import { elapsedSeconds } from "./live-model.ts";
import { useAgentFace } from "./use-agent-face.ts";

/** What an agent is doing has its colour, whoever it is. */
const phaseHues: Record<LiveRun["phase"], number> = {
  waiting: 275,
  thinking: 305,
  writing: 345,
  calling: 200,
  tool: 200,
};

import { useSpeed } from "./use-live.ts";

function Caret() {
  return <b className="m-car" aria-hidden="true" />;
}

function Block({ block, caret }: { block: LiveBlock; caret: boolean }) {
  const { t } = useTranslation("devtools");
  if (block.kind === "think") {
    return (
      <p className="m-live-think">
        {block.text}
        {caret ? <Caret /> : null}
      </p>
    );
  }
  if (block.kind === "text") {
    return (
      <p className="m-flw">
        {block.text}
        {caret ? <Caret /> : null}
      </p>
    );
  }
  const note = block.done ? t("live.argsComplete") : t("live.writingArgs");
  return (
    <div className="m-live-call">
      <small className="m-live-note">
        {block.tool} · {note}
      </small>
      <p className="m-flw m-live-code">
        {block.input}
        {caret ? <Caret /> : null}
      </p>
    </div>
  );
}

function Stream({ run }: { run: LiveRun }) {
  const counts = new Map<string, number>();
  const items = run.blocks.map((block) => {
    const base = block.kind === "call" ? `call-${block.tool}` : block.kind;
    const count = counts.get(base) ?? 0;
    counts.set(base, count + 1);
    return { key: `${base}-${count}`, block };
  });
  const last = run.blocks.at(-1);
  return (
    <div className="m-live-stream">
      {items.map((item) => (
        <Block
          key={item.key}
          block={item.block}
          caret={item.block === last && run.phase !== "tool"}
        />
      ))}
    </div>
  );
}

function Pending({
  run,
  now,
  locale,
}: {
  run: LiveRun;
  now: number;
  locale: Locale;
}) {
  const { t } = useTranslation("devtools");
  if (run.phase === "waiting") {
    return (
      <p className="m-live-note" role="status">
        {t("live.waiting")} · {elapsedSeconds(run.stepStartedAt, now, locale)}
      </p>
    );
  }
  if (run.tool === null) return null;
  return (
    <p className="m-live-note" role="status">
      {t("live.toolRunning", { tool: run.tool.name })} ·{" "}
      {elapsedSeconds(run.tool.startedAt, now, locale)}
    </p>
  );
}

export function LiveRunCard({
  run,
  now,
  threadId,
  onOpenHistory,
}: {
  run: LiveRun;
  now: number;
  threadId: string;
  onOpenHistory: () => void;
}) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const samples = useSpeed(run);
  const stop = useMutation({
    mutationFn: (runId: string) =>
      api(`/api/runs/${encodeURIComponent(runId)}/cancel`, z.unknown(), {
        body: {},
      }),
  });
  const who = useAgentFace(run.agent);
  const conversation =
    run.channel === null ? run.title : `${run.title} · #${run.channel}`;
  return (
    <article
      className="m-pan"
      style={skin({ h: phaseHues[run.phase] })}
      aria-label={conversation}
    >
      <div className="m-flx">
        <Face size={44} who={who} />
        <span className="m-gr">
          <h3>{who.name}</h3>
          <p>
            {run.model}, {t("live.requestLine", { index: run.step })}
          </p>
          <small className="m-live-conv">{conversation}</small>
        </span>
        {run.canStop ? (
          <button
            type="button"
            className="m-bt m-sm"
            disabled={stop.isPending}
            onClick={() => stop.mutate(run.runId)}
          >
            {t("live.stop")}
          </button>
        ) : null}
      </div>
      {stop.error === null ? null : (
        <p role="alert" className="m-err-text">
          {stop.error.message}
        </p>
      )}
      <small className="m-phs">{t(`live.phases.${run.phase}`)}</small>
      <Stream run={run} />
      <Pending run={run} now={now} locale={locale} />
      <DevtoolsLiveSide
        run={run}
        samples={samples}
        threadId={threadId}
        onOpenHistory={onOpenHistory}
      />
    </article>
  );
}
