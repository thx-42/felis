import type { WorkspaceLimitsView } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { Button } from "../ui/button.tsx";
import { errorText } from "./errors.ts";
import { Gauge, GroupHead } from "./kit.tsx";
import { LimitField } from "./limit-field.tsx";
import { fieldText, parseGigabytes, parseWhole } from "./limits-model.ts";
import { useSetWorkspaceLimits } from "./limits-queries.ts";
import { gigabytes, percent } from "./resources-model.ts";
import { hoursText } from "./vm-hours-model.ts";

const gibibyte = 1024 ** 3;

export type ResourceUsage = {
  cpus: number;
  memoryBytes: number;
  vmHours: number | undefined;
};

function LimitsForm({
  workspaceId,
  view,
  onDone,
}: {
  workspaceId: string;
  view: WorkspaceLimitsView;
  onDone: () => void;
}) {
  const { t } = useTranslation("settings");
  const locale = currentLocale();
  const save = useSetWorkspaceLimits(workspaceId);
  const { limits } = view;
  const [cpus, setCpus] = useState(fieldText(limits.cpus, locale));
  const [memory, setMemory] = useState(
    fieldText(
      limits.memoryBytes === null ? null : limits.memoryBytes / gibibyte,
      locale,
    ),
  );
  const [vmHours, setVmHours] = useState(
    fieldText(limits.vmHours ?? null, locale),
  );
  const parsed = {
    cpus: parseWhole(cpus),
    memoryBytes: parseGigabytes(memory),
    vmHours: parseWhole(vmHours),
  };
  const submit = () => {
    const { cpus, memoryBytes, vmHours } = parsed;
    if (cpus === undefined || memoryBytes === undefined) return;
    if (vmHours === undefined) return;
    save.mutate({ cpus, memoryBytes, vmHours }, { onSuccess: onDone });
  };
  const invalid = Object.values(parsed).includes(undefined);
  return (
    <form
      className="m-pan flex flex-col gap-[13px]"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="grid gap-[13px] sm:grid-cols-3">
        <LimitField
          label={t("resources.limits.cpusField")}
          value={cpus}
          placeholder={t("resources.limits.none")}
          onChange={setCpus}
        />
        <LimitField
          label={t("resources.limits.memoryField")}
          value={memory}
          placeholder={t("resources.limits.none")}
          onChange={setMemory}
        />
        <LimitField
          label={t("resources.limits.vmHoursField")}
          value={vmHours}
          placeholder={t("resources.limits.none")}
          onChange={setVmHours}
        />
      </div>
      {invalid ? (
        <p className="m-none">{t("resources.limits.invalid")}</p>
      ) : null}
      {save.isError ? (
        <p role="alert" className="m-err">
          {errorText(save.error)}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>
          {t("resources.limits.cancel")}
        </Button>
        <Button type="submit" size="sm" disabled={invalid || save.isPending}>
          {t("resources.limits.save")}
        </Button>
      </div>
    </form>
  );
}

function CpuGauge({ limit, used }: { limit: number | null; used: number }) {
  const { t } = useTranslation("settings");
  const figure =
    limit === null
      ? t("resources.cores", { count: used })
      : `${t("resources.cores", { count: used })} / ${t("resources.cores", { count: limit })}`;
  return (
    <Gauge
      label={t("resources.tiles.cpus")}
      hint={limit === null ? t("resources.limits.none") : undefined}
      figure={figure}
      ratio={limit === null ? 0 : percent(used, limit) / 100}
    />
  );
}

function MemoryGauge({ limit, used }: { limit: number | null; used: number }) {
  const { t } = useTranslation("settings");
  const locale = currentLocale();
  const gb = (bytes: number) =>
    t("resources.gb", { value: gigabytes(bytes, locale) });
  const figure = limit === null ? gb(used) : `${gb(used)} / ${gb(limit)}`;
  return (
    <Gauge
      label={t("resources.tiles.memory")}
      hint={limit === null ? t("resources.limits.none") : undefined}
      figure={figure}
      ratio={limit === null ? 0 : percent(used, limit) / 100}
    />
  );
}

function VmGauge({
  limit,
  used,
}: {
  limit: number | null | undefined;
  used: number | undefined;
}) {
  const { t } = useTranslation("settings");
  const locale = currentLocale();
  const none = t("resources.limits.none");
  const limitText =
    limit === null || limit === undefined
      ? null
      : t("resources.limits.vmHoursValue", { value: limit });
  const usedText =
    used === undefined
      ? null
      : t("resources.hours", { value: hoursText(used, locale) });
  const figure =
    limitText === null
      ? (usedText ?? none)
      : usedText === null
        ? limitText
        : `${usedText} / ${limitText}`;
  const ratio =
    used === undefined || limit === null || limit === undefined
      ? 0
      : percent(used, limit) / 100;
  return (
    <Gauge
      label={t("resources.limits.vmHoursField")}
      hint={limitText === null && usedText !== null ? none : undefined}
      figure={figure}
      ratio={ratio}
    />
  );
}

function LimitsGauges({
  view,
  usage,
}: {
  view: WorkspaceLimitsView;
  usage: ResourceUsage;
}) {
  return (
    <div className="m-box">
      <CpuGauge limit={view.limits.cpus} used={usage.cpus} />
      <MemoryGauge limit={view.limits.memoryBytes} used={usage.memoryBytes} />
      <VmGauge limit={view.limits.vmHours} used={usage.vmHours} />
    </div>
  );
}

/** The workspace's limits, as the board's « Limites » card, with their editor. */
export function ResourceLimits({
  workspaceId,
  view,
  usage,
}: {
  workspaceId: string;
  view: WorkspaceLimitsView;
  usage: ResourceUsage;
}) {
  const { t } = useTranslation("settings");
  const [editing, setEditing] = useState(false);
  return (
    <section>
      <GroupHead
        title={t("resources.limits.title")}
        action={
          view.canEdit && !editing ? (
            <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
              {t("resources.limits.edit")}
            </Button>
          ) : null
        }
      />
      {editing ? (
        <LimitsForm
          workspaceId={workspaceId}
          view={view}
          onDone={() => setEditing(false)}
        />
      ) : (
        <LimitsGauges view={view} usage={usage} />
      )}
    </section>
  );
}
