import type { VmUsage, WorkspaceLimitsView } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { icons } from "../manage/icons.ts";
import { Button } from "../ui/button.tsx";
import { errorText } from "./errors.ts";
import { EmptyState } from "./kit.tsx";
import { LimitField } from "./limit-field.tsx";
import { fieldText, parseWhole } from "./limits-model.ts";
import { useSetWorkspaceLimits, useWorkspaceLimits } from "./limits-queries.ts";
import { capBar, hoursText, totalCost, vmHoursRows } from "./vm-hours-model.ts";
import { useVmUsage } from "./vm-queries.ts";

/** The monthly cap's editor: the other limits are sent back unchanged. */
function CapForm({
  workspaceId,
  view,
  onDone,
}: {
  workspaceId: string;
  view: WorkspaceLimitsView;
  onDone: () => void;
}) {
  const { t } = useTranslation("settings");
  const save = useSetWorkspaceLimits(workspaceId);
  const [text, setText] = useState(
    fieldText(view.limits.vmHours ?? null, currentLocale()),
  );
  const parsed = parseWhole(text);
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (parsed === undefined) return;
        save.mutate({ ...view.limits, vmHours: parsed }, { onSuccess: onDone });
      }}
    >
      <div className="w-56">
        <LimitField
          label={t("vm.hours.capField")}
          value={text}
          placeholder={t("vm.hours.none")}
          onChange={setText}
        />
      </div>
      <Button variant="ghost" size="sm" onClick={onDone}>
        {t("vm.hours.cancel")}
      </Button>
      <Button
        type="submit"
        size="sm"
        disabled={parsed === undefined || save.isPending}
      >
        {t("vm.hours.save")}
      </Button>
      {parsed === undefined ? (
        <p className="t3 w-full text-xs">{t("vm.hours.invalid")}</p>
      ) : null}
      {save.isError ? (
        <p role="alert" className="w-full text-sm text-danger">
          {errorText(save.error)}
        </p>
      ) : null}
    </form>
  );
}

/** « Ce mois »: the hours against the cap, with its bar. */
function CapLine({ usage }: { usage: VmUsage }) {
  const { t } = useTranslation("settings");
  const locale = currentLocale();
  const bar = capBar(usage);
  const used = hoursText(usage.hours, locale);
  return (
    <div className="flex items-center gap-3">
      <span className="t3 text-xs">{t("vm.hours.title")}</span>
      <span className="flex-1">
        {bar === null ? null : (
          <span className={cn("bar block h-1", bar.reached ? "" : "accent")}>
            <i style={{ width: `${bar.share}%` }} />
          </span>
        )}
      </span>
      <span className={cn("num t2", bar?.reached && "text-danger")}>
        {usage.cap === null
          ? t("vm.hours.usedNoCap", { used })
          : t("vm.hours.used", { used, cap: usage.cap })}
      </span>
    </div>
  );
}

function MachineLines({ usage }: { usage: VmUsage }) {
  const { t } = useTranslation("settings");
  const locale = currentLocale();
  const total = totalCost(usage, locale);
  if (usage.machines.length === 0) {
    return <EmptyState icon={icons.machines} text={t("vm.hours.empty")} />;
  }
  return (
    <div className="flex flex-col">
      {vmHoursRows(usage, locale).map((row) => (
        <div key={row.key} className="row flex min-h-9 items-center gap-3 px-2">
          <span className={cn("flex-1 truncate", row.gone && "t3")}>
            {row.name}
          </span>
          {row.gone ? <span className="chip">{t("vm.hours.gone")}</span> : null}
          {row.asleepAfter === null ? null : (
            <span className="t2 flex items-center gap-2 text-sm">
              <i className="dot off" />
              {t("vm.hours.asleep", { hours: row.asleepAfter })}
            </span>
          )}
          <span className="num w-16 text-right">
            {t("vm.hours.value", { hours: row.hours })}
          </span>
          <span className="num t2 w-24 text-right">
            {row.cost ?? t("vm.hours.noPrice")}
          </span>
        </div>
      ))}
      <div className="flex min-h-9 items-center gap-3 border-t border-line px-2 font-medium">
        <span className="flex-1">{t("vm.hours.total")}</span>
        <span className="num w-16 text-right">
          {t("vm.hours.value", {
            hours: hoursText(usage.hours, locale),
          })}
        </span>
        <span className="num w-24 text-right">{total ?? "—"}</span>
      </div>
    </div>
  );
}

/** The month's provider hours and estimated cost by machine, and the cap (D-165). */
export function VmHoursCard({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("settings");
  const usage = useVmUsage(workspaceId);
  const limits = useWorkspaceLimits(workspaceId).data;
  const [editing, setEditing] = useState(false);
  if (usage.isError) {
    return (
      <p role="alert" className="text-sm text-danger">
        {errorText(usage.error)}
      </p>
    );
  }
  if (usage.data === undefined) return null;
  const cap = usage.data.cap;
  return (
    <div className="card flex flex-col gap-4 px-4 pt-3.5 pb-4">
      <div className="flex items-center gap-3">
        <span className="t2 flex-1">
          {t("vm.hours.cap")} ·{" "}
          <span className="num">
            {cap === null
              ? t("vm.hours.none")
              : t("vm.hours.capValue", { hours: cap })}
          </span>
        </span>
        {limits?.canEdit && !editing ? (
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            {t("vm.hours.edit")}
          </Button>
        ) : null}
      </div>
      {editing && limits ? (
        <CapForm
          workspaceId={workspaceId}
          view={limits}
          onDone={() => setEditing(false)}
        />
      ) : null}
      <CapLine usage={usage.data} />
      <MachineLines usage={usage.data} />
    </div>
  );
}
