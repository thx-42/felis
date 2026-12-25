import {
  apiKeyPresetSchema,
  type DevtoolsEntry,
  type DevtoolsReplayInput,
  type DevtoolsReplayResult,
  devtoolsReplayOptionsSchema,
  devtoolsReplayResultSchema,
  type Provider,
  type ReplayModel,
  type ReplayPiece,
} from "@felis/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { api } from "../lib/api.ts";
import { prettyModel } from "../models/model-name.ts";
import { useModels, useProviders } from "../onboarding/queries.ts";
import { formatCompact, formatDuration } from "./use-trace.ts";

type RequestEntry = Extract<DevtoolsEntry, { type: "REQUEST" }>;

function eligible(provider: Provider): boolean {
  return (
    provider.preset !== "elevenlabs" &&
    apiKeyPresetSchema.safeParse(provider.preset).success
  );
}

function ProviderModels({
  provider,
  chosen,
  fallback,
  onChoose,
}: {
  provider: Provider;
  chosen: ReplayModel | undefined;
  fallback: ReplayModel | undefined;
  onChoose: (model: ReplayModel) => void;
}) {
  const { t } = useTranslation("devtools");
  const models = useModels(provider.id);
  if (models.isError) {
    return (
      <span role="alert" className="m-err-text">
        {t("replay.modelLoadFailed", { name: provider.name })}
      </span>
    );
  }
  const list = models.data?.models ?? [];
  return (
    <>
      {list.map((model) => {
        const target: ReplayModel = { provider: provider.name, model };
        const active =
          chosen === undefined
            ? fallback !== undefined &&
              fallback.provider === target.provider &&
              fallback.model === target.model
            : chosen.provider === target.provider &&
              chosen.model === target.model;
        return (
          <button
            key={`${provider.id}:${model}`}
            type="button"
            className={active ? "m-on" : undefined}
            aria-pressed={active}
            title={provider.name}
            onClick={() => onChoose(target)}
          >
            {prettyModel(model)}
          </button>
        );
      })}
    </>
  );
}

function ModelList({
  providers,
  chosen,
  fallback,
  onChoose,
}: {
  providers: readonly Provider[];
  chosen: ReplayModel | undefined;
  fallback: ReplayModel | undefined;
  onChoose: (model: ReplayModel) => void;
}) {
  const { t } = useTranslation("devtools");
  if (providers.length === 0) {
    return (
      <span className="m-hint2" style={{ textAlign: "left" }}>
        {t("replay.noModels")}
      </span>
    );
  }
  return (
    <>
      {providers.map((provider) => (
        <ProviderModels
          key={provider.id}
          provider={provider}
          chosen={chosen}
          fallback={fallback}
          onChoose={onChoose}
        />
      ))}
    </>
  );
}

function OmittedPieces({
  pieces,
  omit,
  onToggle,
}: {
  pieces: readonly ReplayPiece[];
  omit: ReadonlySet<string>;
  onToggle: (id: string) => void;
}) {
  const { t } = useTranslation("devtools");
  if (pieces.length === 0) return null;
  return (
    <>
      <small className="m-lb">{t("replay.without")}</small>
      <span className="m-chs">
        {pieces.map((piece) => {
          const active = omit.has(piece.id);
          const label =
            piece.kind === "context" && piece.piece !== null
              ? t(`pieces.${piece.piece}`)
              : piece.excerpt;
          return (
            <button
              key={piece.id}
              type="button"
              className={active ? "m-on" : undefined}
              aria-pressed={active}
              onClick={() => onToggle(piece.id)}
            >
              {label}
            </button>
          );
        })}
      </span>
    </>
  );
}

function obtained(result: DevtoolsReplayResult): string {
  const parts = result.after.text === "" ? [] : [result.after.text];
  for (const call of result.after.toolCalls) {
    parts.push(`${call.toolName}(${JSON.stringify(call.input)})`);
  }
  return parts.join("\n");
}

function ReplayResult({ result }: { result: DevtoolsReplayResult }) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const verdict =
    result.sameToolCall === null
      ? t("replay.noTool")
      : result.sameToolCall
        ? t("replay.sameTool")
        : t("replay.differentTool");
  const output = obtained(result);
  return (
    <>
      <div className="m-rpr">
        <div>
          <small>{t("replay.before")}</small>
          <b>{formatCompact(result.before.tokens, locale)}</b>
          <span>{formatDuration(result.before.durationMs, locale) || "—"}</span>
        </div>
        <div className="m-on">
          <small>{t("replay.after")}</small>
          <b>{formatCompact(result.after.tokens, locale)}</b>
          <span>{formatDuration(result.after.durationMs, locale) || "—"}</span>
        </div>
        <p>{verdict}</p>
      </div>
      {output === "" ? null : <pre className="m-cdx">{output}</pre>}
    </>
  );
}

function useReplay(threadId: string, workspaceId: string, entry: RequestEntry) {
  const options = useQuery({
    queryKey: ["devtools", "replay", threadId, entry.id],
    queryFn: () =>
      api(
        `/api/devtools/threads/${encodeURIComponent(threadId)}/steps/${encodeURIComponent(entry.id)}/replay`,
        devtoolsReplayOptionsSchema,
      ),
  });
  const providers = (useProviders(workspaceId).data ?? []).filter(eligible);
  const [chosen, setChosen] = useState<ReplayModel | undefined>(undefined);
  const [omit, setOmit] = useState<Set<string>>(new Set());
  const replay = useMutation({
    mutationFn: (body: DevtoolsReplayInput) =>
      api(
        `/api/devtools/threads/${encodeURIComponent(threadId)}/replay`,
        devtoolsReplayResultSchema,
        { body },
      ),
  });
  const fallback = providers.some((item) => item.name === entry.provider)
    ? { provider: entry.provider, model: entry.model }
    : undefined;
  const pieces = (options.data?.pieces ?? []).filter(
    (piece) => piece.tokens > 900,
  );
  function toggle(id: string): void {
    setOmit((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function run(): void {
    const model = chosen ?? fallback;
    replay.mutate({
      requestId: entry.id,
      ...(model === undefined ? {} : { model }),
      omit: [...omit],
    });
  }
  return {
    providers,
    chosen,
    setChosen,
    fallback,
    pieces,
    omit,
    toggle,
    run,
    replay,
  };
}

/** Sends one recorded request again with another model and/or less context. */
export function DevtoolsReplay({
  threadId,
  workspaceId,
  entry,
}: {
  threadId: string;
  workspaceId: string;
  entry: RequestEntry;
}) {
  const { t } = useTranslation("devtools");
  const state = useReplay(threadId, workspaceId, entry);
  return (
    <div className="m-pan m-rpl">
      <div className="m-flx">
        <span className="m-gr">
          <b>{t("replay.title")}</b>
          <p className="m-hint2" style={{ textAlign: "left" }}>
            {t("replay.subtitle")}
          </p>
        </span>
      </div>
      <small className="m-lb">{t("replay.with")}</small>
      <span className="m-chs">
        <ModelList
          providers={state.providers}
          chosen={state.chosen}
          fallback={state.fallback}
          onChoose={state.setChosen}
        />
      </span>
      <OmittedPieces
        pieces={state.pieces}
        omit={state.omit}
        onToggle={state.toggle}
      />
      <button
        type="button"
        className="m-bt m-go"
        disabled={state.replay.isPending}
        onClick={state.run}
      >
        {state.replay.isPending ? t("replay.running") : t("replay.run")}
      </button>
      {state.replay.error === null ? null : (
        <p role="alert" className="m-err-text">
          {state.replay.error.message || t("replay.failed")}
        </p>
      )}
      {state.replay.data === undefined ? null : (
        <ReplayResult result={state.replay.data} />
      )}
    </div>
  );
}
