import type { SensorHook, SensorView } from "@felis/shared";
import { useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { Card, CardTitle } from "../ui/card.tsx";
import { errorText } from "./errors.ts";
import { Section } from "./section.tsx";
import { SensorForm } from "./sensor-form.tsx";
import {
  useDeleteSensor,
  useSaveSensor,
  useSensors,
  useTestSensor,
} from "./sensors-queries.ts";

/** What Google's return said. */
function GoogleOutcome() {
  const { t } = useTranslation("settings");
  const { google } = useSearch({ strict: false });
  if (!google) return null;
  return (
    <p
      role="status"
      className={cn(
        "card p-3 text-sm",
        google === "connected" ? "text-ok" : "text-danger",
      )}
    >
      {t(`sensors.google.${google}`)}
    </p>
  );
}

function SensorRow({
  workspaceId,
  sensor,
}: {
  workspaceId: string;
  sensor: SensorView;
}) {
  const { t, i18n } = useTranslation("settings");
  const test = useTestSensor(workspaceId);
  const remove = useDeleteSensor(workspaceId);
  const result = test.data;
  return (
    <li className="row flex-wrap items-start py-2.5">
      <div className="min-w-0 flex-1">
        <div className="font-medium">
          {sensor.name}{" "}
          <small className="t3 font-normal">
            · {t(`sensors.kinds.${sensor.kind}`)}
          </small>
        </div>
        {sensor.config.kind === "caldav" ? (
          <small className="t3 mono break-all text-xs">
            {sensor.config.google
              ? t("sensors.sources.google")
              : sensor.config.url}
          </small>
        ) : null}
        <div className="t2 mt-0.5 flex items-center gap-2 text-xs">
          <i
            aria-hidden="true"
            className={cn(
              "dot",
              sensor.error ? "err" : sensor.checkedAt ? "" : "off",
            )}
          />
          {sensor.kind === "webhook"
            ? t("sensors.hookUrl", {
                url: `${window.location.origin}/hooks/${sensor.id}`,
              })
            : sensor.checkedAt
              ? t("sensors.checked", {
                  at: new Date(sensor.checkedAt).toLocaleString(i18n.language),
                })
              : t("sensors.never")}
        </div>
        {sensor.error ? (
          <p role="alert" className="text-xs text-danger">
            {t("sensors.failed", { code: sensor.error })}
          </p>
        ) : null}
        {result ? (
          <p role="status" className="text-xs text-ok">
            {result.calendars
              ? t("sensors.calendars", { names: result.calendars.join(", ") })
              : t("sensors.messages", { count: result.messages ?? 0 })}
          </p>
        ) : null}
        {test.error || remove.error ? (
          <p role="alert" className="text-xs text-danger">
            {errorText(test.error ?? remove.error)}
          </p>
        ) : null}
      </div>
      {sensor.kind === "webhook" ? null : (
        <Button
          variant="secondary"
          size="sm"
          disabled={test.isPending}
          onClick={() => test.mutate(sensor.id)}
        >
          {t("sensors.test")}
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        disabled={remove.isPending}
        onClick={() => remove.mutate(sensor.id)}
      >
        {t("sensors.remove")}
      </Button>
    </li>
  );
}

/** Shown once: the webhook's address and secret, to copy now. */
function NewHook({ hook }: { hook: SensorHook }) {
  const { t } = useTranslation("settings");
  return (
    <div
      role="status"
      className="rounded-md border border-line-2 bg-raised p-3 text-sm"
    >
      <p className="font-medium">{t("sensors.hookOnce")}</p>
      <code className="mono block break-all">{`${window.location.origin}${hook.url}`}</code>
      <code className="mono block break-all">
        Authorization: Bearer {hook.secret}
      </code>
    </div>
  );
}

/** Mailboxes, calendars and webhooks that start workflows. */
export function SensorsPage({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("settings");
  const sensors = useSensors(workspaceId);
  const save = useSaveSensor(workspaceId);
  const [hook, setHook] = useState<SensorHook>();
  return (
    <div className="flex max-w-[760px] flex-col gap-7">
      <GoogleOutcome />
      <Section title={t("sensors.connected")}>
        {sensors.error ? (
          <p role="alert" className="text-sm text-danger">
            {errorText(sensors.error)}
          </p>
        ) : null}
        {(sensors.data?.sensors ?? []).length === 0 ? null : (
          <ul className="card flex flex-col p-1.5">
            {(sensors.data?.sensors ?? []).map((sensor) => (
              <SensorRow
                key={sensor.id}
                workspaceId={workspaceId}
                sensor={sensor}
              />
            ))}
          </ul>
        )}
        {sensors.data?.sensors.length === 0 ? (
          <p className="t3 text-sm">{t("sensors.empty")}</p>
        ) : null}
      </Section>
      <Card className="flex flex-col gap-3">
        <CardTitle>{t("sensors.new")}</CardTitle>
        {hook ? <NewHook hook={hook} /> : null}
        <SensorForm
          workspaceId={workspaceId}
          saving={save.isPending}
          onSave={(data) =>
            save.mutate(
              { data },
              { onSuccess: (created) => setHook(created.hook) },
            )
          }
        />
        {save.error ? (
          <p role="alert" className="text-sm text-danger">
            {errorText(save.error)}
          </p>
        ) : null}
      </Card>
    </div>
  );
}
