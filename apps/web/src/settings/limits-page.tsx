import type { AiSettings } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { Box } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import { SettingsPane } from "../manage/frame.tsx";
import { Face } from "../shell/faces.tsx";
import { Select } from "../ui/select.tsx";
import { useAiSettings, useSaveAiSettings } from "./ai-queries.ts";
import { errorText } from "./errors.ts";
import { Gauge } from "./kit.tsx";
import { moneyText, tokensText } from "./usage/format.ts";

type PartProps = {
  settings: AiSettings;
  disabled: boolean;
  onChange: (patch: Partial<AiSettings>) => void;
};

/** A few usual amounts, "none" among them, and the one kept when it is another. */
function Amount({
  title,
  text,
  value,
  usual,
  none,
  label,
  disabled,
  onChange,
}: {
  title: string;
  text?: string | undefined;
  value: number | null;
  usual: readonly number[];
  /** What no limit is called, when there may be none. */
  none?: string | undefined;
  label: (amount: number) => string;
  disabled: boolean;
  onChange: (value: number | null) => void;
}) {
  const amounts = [...new Set([...usual, ...(value === null ? [] : [value])])];
  return (
    <Row
      title={title}
      text={text}
      aside={
        <Select
          className="m-stsel"
          label={title}
          value={String(value ?? "")}
          disabled={disabled}
          options={[
            ...(none === undefined ? [] : [{ id: "", label: none }]),
            ...amounts
              .sort((one, other) => one - other)
              .map((amount) => ({ id: String(amount), label: label(amount) })),
          ]}
          onChange={(id) => onChange(id === "" ? null : Number(id))}
        />
      }
    />
  );
}

function Spending({
  settings,
  disabled,
  spent,
  onChange,
}: PartProps & { spent: number }) {
  const { t } = useTranslation("settings");
  const { spendCap, warnSpend } = settings;
  return (
    <Box title={t("limits.month")}>
      <Gauge
        label={t("limits.spent")}
        hint={
          spendCap === null
            ? t("limits.spentHint")
            : t("limits.of", { cap: moneyText(spendCap) })
        }
        ratio={spendCap === null ? 0 : Math.min(1, spent / spendCap)}
        figure={moneyText(spent)}
      />
      <Amount
        title={t("limits.cap")}
        text={t("limits.capHint")}
        value={spendCap}
        usual={[10, 20, 50]}
        none={t("limits.none")}
        label={moneyText}
        disabled={disabled}
        onChange={(next) => onChange({ spendCap: next })}
      />
      <Row
        title={t("limits.warn")}
        aside={
          <Switch
            label={t("limits.warn")}
            checked={warnSpend}
            disabled={disabled || spendCap === null}
            onChange={(on) => onChange({ warnSpend: on })}
          />
        }
      />
    </Box>
  );
}

const caps = { medium: 20_000_000, light: 5_000_000 } as const;

function AgentLimits({
  workspaceId,
  settings,
  disabled,
  used,
  onChange,
}: PartProps & {
  workspaceId: string;
  used: Readonly<Record<string, number>>;
}) {
  const { t } = useTranslation("settings");
  const agents = (useAgents().data?.agents ?? []).filter(
    (one) => one.workspaceId === workspaceId && !one.personal,
  );
  if (agents.length === 0) return null;
  const set = (id: string, cap: number) => {
    const { [id]: _old, ...rest } = settings.agentCaps;
    onChange({ agentCaps: cap === 0 ? rest : { ...rest, [id]: cap } });
  };
  return (
    <>
      <Box title={t("models.limits")}>
        {agents.map((agent) => {
          const cap = settings.agentCaps[agent.id] ?? 0;
          const usual = [0, caps.medium, caps.light] as number[];
          return (
            <Row
              key={agent.id}
              lead={<Face who={agent} size={36} />}
              title={agent.name}
              text={t("models.used", {
                tokens: tokensText(used[agent.id] ?? 0),
              })}
              aside={
                <Select
                  className="m-stsel"
                  label={agent.name}
                  value={String(cap)}
                  disabled={disabled}
                  options={[
                    { id: "0", label: t("models.free") },
                    { id: String(caps.medium), label: t("models.medium") },
                    { id: String(caps.light), label: t("models.light") },
                    ...(usual.includes(cap)
                      ? []
                      : [
                          {
                            id: String(cap),
                            label: t("models.custom", {
                              tokens: tokensText(cap),
                            }),
                          },
                        ]),
                  ]}
                  onChange={(id) => set(agent.id, Number(id))}
                />
              }
            />
          );
        })}
      </Box>
      <p className="m-hint2">{t("models.limitsHint")}</p>
    </>
  );
}

function Safeguards({ settings, disabled, onChange }: PartProps) {
  const { t } = useTranslation("settings");
  return (
    <Box title={t("limits.safeguards")}>
      <Amount
        title={t("limits.turns")}
        text={t("limits.turnsHint")}
        value={settings.agentTurns}
        usual={[4, 10, 25]}
        none={t("limits.unlimited")}
        label={String}
        disabled={disabled}
        onChange={(agentTurns) => onChange({ agentTurns })}
      />
      <Amount
        title={t("limits.subAgents")}
        value={settings.subAgents}
        usual={[1, 2, 4]}
        label={String}
        disabled={disabled}
        onChange={(next) => next !== null && onChange({ subAgents: next })}
      />
      <Row
        title={t("limits.loops")}
        text={t("limits.loopsHint")}
        aside={
          <Switch
            label={t("limits.loops")}
            checked={settings.cutLoops}
            disabled={disabled}
            onChange={(cutLoops) => onChange({ cutLoops })}
          />
        }
      />
    </Box>
  );
}

function Limits({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("common");
  const view = useAiSettings(workspaceId);
  const save = useSaveAiSettings(workspaceId);
  if (view.error)
    return (
      <p role="alert" className="m-err">
        {errorText(view.error)}
      </p>
    );
  if (!view.data) return <p className="m-emp">{t("loading")}</p>;
  const { settings, canEdit, usedByAgent, spent } = view.data;
  const shared = {
    settings,
    disabled: !canEdit || save.isPending,
    onChange: (patch: Partial<AiSettings>) =>
      save.mutate({ ...settings, ...patch }),
  };
  return (
    <>
      {save.error ? (
        <p role="alert" className="m-err">
          {errorText(save.error)}
        </p>
      ) : null}
      <Spending {...shared} spent={spent} />
      <AgentLimits {...shared} workspaceId={workspaceId} used={usedByAgent} />
      <Safeguards {...shared} />
    </>
  );
}

/** « Limites »: what a month may cost, each agent's share, and what stops one that runs away. */
export function LimitsPage({
  workspaceId,
  onBack,
}: {
  workspaceId: string;
  onBack: () => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <SettingsPane title={t("menu.limits.name")} onBack={onBack}>
      <Limits workspaceId={workspaceId} />
    </SettingsPane>
  );
}
