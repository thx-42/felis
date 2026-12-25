import type { SensorHook } from "@felis/shared";
import { useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Sheet } from "../kit/sheet.tsx";
import { cn } from "../lib/cn.ts";
import { icons } from "../manage/icons.ts";
import { errorText } from "./errors.ts";
import { AddTile, cardGrid, EmptyState, GroupHead } from "./kit.tsx";
import {
  SensorCard,
  SensorFace,
  type SensorKind,
  sensorKinds,
} from "./sensor-card.tsx";
import { SensorForm } from "./sensor-form.tsx";
import { useSaveSensor, useSensors } from "./sensors-queries.ts";

/** What Google's return said. */
function GoogleOutcome() {
  const { t } = useTranslation("settings");
  const { google } = useSearch({ strict: false });
  if (!google) return null;
  return (
    <p
      role="status"
      className={cn(
        "m-pan m-stcard text-sm",
        google === "connected" ? "text-ok" : "text-danger",
      )}
    >
      {t(`sensors.google.${google}`)}
    </p>
  );
}

/** Shown once: the webhook's address and secret, to copy now. */
function NewHook({ hook }: { hook: SensorHook }) {
  const { t } = useTranslation("settings");
  return (
    <div
      role="status"
      className="rounded-md border border-line-2 bg-raised p-[13px] text-sm"
    >
      <p className="font-medium">{t("sensors.hookOnce")}</p>
      <code className="mono block break-all">{`${window.location.origin}${hook.url}`}</code>
      <code className="mono block break-all">
        Authorization: Bearer {hook.secret}
      </code>
    </div>
  );
}

function AddSensor({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("settings");
  const save = useSaveSensor(workspaceId);
  const [hook, setHook] = useState<SensorHook>();
  const [adding, setAdding] = useState<SensorKind | null>(null);
  const open = (kind: SensorKind) => {
    setHook(undefined);
    setAdding(kind);
  };
  return (
    <section>
      <GroupHead title={t("sensors.new")} />
      <div className="m-box">
        {sensorKinds.map((kind) => (
          <AddTile
            key={kind}
            face={<SensorFace kind={kind} />}
            title={t(`sensors.kinds.${kind}`)}
            hint={t(`sensors.addHints.${kind}`)}
            onAdd={() => open(kind)}
          />
        ))}
      </div>
      {adding === null ? null : (
        <Sheet
          title={t(`sensors.kinds.${adding}`)}
          onClose={() => setAdding(null)}
        >
          {hook ? (
            <NewHook hook={hook} />
          ) : (
            <SensorForm
              key={adding}
              workspaceId={workspaceId}
              initialKind={adding}
              saving={save.isPending}
              onSave={(data) =>
                save.mutate(
                  { data },
                  {
                    onSuccess: (created) => {
                      setHook(created.hook);
                      if (!created.hook) setAdding(null);
                    },
                  },
                )
              }
            />
          )}
          {save.error ? (
            <p role="alert" className="m-err">
              {errorText(save.error)}
            </p>
          ) : null}
        </Sheet>
      )}
    </section>
  );
}

/** Mailboxes, calendars and webhooks that start workflows. */
export function SensorsPage({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("settings");
  const sensors = useSensors(workspaceId);
  const list = sensors.data?.sensors ?? [];
  return (
    <div>
      <GoogleOutcome />
      <section>
        <GroupHead
          title={t("sensors.connected")}
          meta={sensors.data === undefined ? undefined : list.length}
        />
        {sensors.error ? (
          <p role="alert" className="m-err">
            {errorText(sensors.error)}
          </p>
        ) : null}
        {list.length === 0 ? (
          sensors.data?.sensors.length === 0 ? (
            <EmptyState icon={icons.sensors} text={t("sensors.empty")} />
          ) : null
        ) : (
          <div className={cardGrid}>
            {list.map((sensor) => (
              <SensorCard
                key={sensor.id}
                workspaceId={workspaceId}
                sensor={sensor}
              />
            ))}
          </div>
        )}
      </section>
      <AddSensor workspaceId={workspaceId} />
    </div>
  );
}
