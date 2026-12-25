import type { VmUsage, WorkspaceLimitsView } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { Row } from "../kit/row.tsx";
import { icons } from "../manage/icons.ts";
import { Button } from "../ui/button.tsx";
import { errorText } from "./errors.ts";
import { EmptyState, Gauge } from "./kit.tsx";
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
      className="flex flex-wrap items-end gap-2 py-[13px]"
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
        <p role="alert" className="m-err">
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
    <Gauge
      label={t("vm.hours.title")}
      figure={
        usage.cap === null
          ? t("vm.hours.usedNoCap", { used })
          : t("vm.hours.used", { used, cap: usage.cap })
      }
      ratio={bar === null ? 0 : bar.share / 100}
    />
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
    <>
      {vmHoursRows(usage, locale).map((row) => (
        <Row
          key={row.key}
          title={row.name}
          text={[
            row.gone ? t("vm.hours.gone") : null,
            row.asleepAfter === null
              ? null
              : t("vm.hours.asleep", { hours: row.asleepAfter }),
            row.cost ?? t("vm.hours.noPrice"),
          ]
            .filter(Boolean)
            .join(" · ")}
          aside={
            <b className="m-gv">{t("vm.hours.value", { hours: row.hours })}</b>
          }
        />
      ))}
      <Row
        title={<b>{t("vm.hours.total")}</b>}
        text={total ?? undefined}
        aside={
          <b className="m-gv">
            {t("vm.hours.value", { hours: hoursText(usage.hours, locale) })}
          </b>
        }
      />
    </>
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
      <p role="alert" className="m-err">
        {errorText(usage.error)}
      </p>
    );
  }
  if (usage.data === undefined) return null;
  const cap = usage.data.cap;
  return (
    <div className="m-box">
      <CapLine usage={usage.data} />
      {editing && limits ? (
        <CapForm
          workspaceId={workspaceId}
          view={limits}
          onDone={() => setEditing(false)}
        />
      ) : (
        <Row
          title={t("vm.hours.cap")}
          text={
            cap === null
              ? t("vm.hours.none")
              : t("vm.hours.capValue", { hours: cap })
          }
          aside={
            limits?.canEdit ? (
              <Button size="sm" onClick={() => setEditing(true)}>
                {t("vm.hours.edit")}
              </Button>
            ) : null
          }
        />
      )}
      <MachineLines usage={usage.data} />
    </div>
  );
}
