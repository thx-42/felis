import type { InstanceUpdate, UpdateState } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FelisCat } from "../avatar/felis-cat.tsx";
import { desktopBridge } from "../desktop/bridge.ts";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { Highlights } from "../updates/highlights.tsx";
import {
  useAppUpdate,
  useInstanceActions,
  useInstanceUpdate,
} from "../updates/queries.ts";
import { useUpdates } from "../updates/use-updates.ts";
import { ChannelRow } from "./channel-row.tsx";
import { GroupHead, SetCard } from "./kit.tsx";
import { InstallRow, ReleaseLinks } from "./release-links.tsx";

function VersionFace({
  next,
  current,
}: {
  next: ReturnType<typeof useUpdates>["next"];
  current: string;
}) {
  const { t } = useTranslation("updates");
  return (
    <>
      <span className="grid size-14 flex-none place-items-center rounded-[16px] bg-raised">
        <FelisCat size={40} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <strong className="flex items-center gap-2 font-semibold text-xl tracking-tight">
          <i aria-hidden="true" className={cn("dot", next ? "busy" : "")} />
          {next
            ? t("page.ready", { version: next.version })
            : t("page.upToDate")}
        </strong>
        <p className="text-ink-2 text-sm">
          {next
            ? t("page.youHave", { version: current })
            : t("page.version", { version: current })}
        </p>
      </div>
    </>
  );
}

function VersionCard({
  current,
  canSearch,
}: {
  current: string;
  canSearch: boolean;
}) {
  const { t } = useTranslation("updates");
  const updates = useUpdates();
  const actions = useInstanceActions();
  const desktop = useAppUpdate();
  const checkApp = desktop.state?.updatable && !desktop.state.withInstance;
  const [searching, setSearching] = useState(false);
  const { next } = updates;
  const fetching = searching || updates.phase === "fetching";
  const search = async () => {
    setSearching(true);
    await Promise.all([
      canSearch && actions.check(),
      checkApp && desktop.check(),
    ]);
    setSearching(false);
  };
  return (
    <SetCard tint="var(--accent)" className="min-h-0 gap-4">
      <div className="relative flex flex-wrap items-center gap-4">
        <VersionFace next={next} current={current} />
        {next ? (
          <Button variant="accent" onClick={() => updates.install("now")}>
            {t("now")}
          </Button>
        ) : canSearch || checkApp ? (
          <Button
            variant="secondary"
            disabled={fetching}
            onClick={() => void search()}
          >
            {fetching ? t("page.fetching") : t("page.search")}
          </Button>
        ) : null}
      </div>
      {actions.failed || desktop.failed || updates.failed ? (
        <p role="alert" className="relative text-danger text-sm">
          {t("error")}
        </p>
      ) : null}
    </SetCard>
  );
}

function AutoRow({
  on,
  hint,
  onChange,
}: {
  on: boolean;
  hint: string;
  onChange: (on: boolean) => void;
}) {
  const { t } = useTranslation("updates");
  return (
    <label className="flex min-h-[54px] items-center gap-3.5 border-line border-t px-3.5 py-2.5 text-sm first:border-t-0">
      <span className="flex-1">
        <span className="block font-medium">{t("page.auto")}</span>
        <span className="t3 text-[13px]">{hint}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-label={t("page.auto")}
        aria-checked={on}
        className="peer sr-only"
        checked={on}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span
        aria-hidden="true"
        className={cn(
          "switch peer-focus-visible:ring-2 peer-focus-visible:ring-accent",
          on && "on",
        )}
      />
    </label>
  );
}

/** Whoever installed felis updates it, or the app around it does. */
function Auto({
  instance,
  app,
}: {
  instance: InstanceUpdate | undefined;
  app: UpdateState | undefined;
}) {
  const { t } = useTranslation("updates");
  const actions = useInstanceActions();
  const ofApp = useAppUpdate();
  if (instance?.updatable === "yes") {
    return (
      <AutoRow
        on={instance.auto}
        hint={t("page.autoHint")}
        onChange={actions.setAuto}
      />
    );
  }
  return (
    <>
      {instance ? (
        <p className="t2 flex min-h-[54px] items-center border-line border-t px-3.5 py-2.5 text-sm first:border-t-0">
          {t(`page.${instance.updatable}`)}
        </p>
      ) : null}
      {app?.updatable ? (
        <AutoRow
          on={app.auto}
          hint={t("page.autoHintApp")}
          onChange={ofApp.setAuto}
        />
      ) : null}
    </>
  );
}

/** The instance's channel, and the Mac app's when it follows its own. */
function Channels({
  instance,
  app,
}: {
  instance: InstanceUpdate | undefined;
  app: UpdateState | undefined;
}) {
  const { t } = useTranslation("updates");
  const actions = useInstanceActions();
  const ofApp = useAppUpdate();
  const ofInstance = instance?.updatable === "yes";
  return (
    <>
      {ofInstance ? (
        <ChannelRow
          label={t("page.channel")}
          channel={instance.channel}
          current={instance.current}
          onChange={actions.setChannel}
        />
      ) : null}
      {app?.updatable && !(ofInstance && app.withInstance) ? (
        <ChannelRow
          label={ofInstance ? t("page.channelApp") : t("page.channel")}
          channel={app.channel}
          current={app.current}
          onChange={ofApp.setChannel}
        />
      ) : null}
    </>
  );
}

function UpdateSettings({
  instance,
  app,
  install,
}: {
  instance: InstanceUpdate | undefined;
  app: UpdateState | undefined;
  install: boolean;
}) {
  const hasSettings = instance !== undefined || app?.updatable === true;
  return (
    <div className="flex flex-col gap-6">
      {hasSettings ? (
        <div className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface">
          <Auto instance={instance} app={app} />
          <Channels instance={instance} app={app} />
        </div>
      ) : null}
      {install ? <InstallRow /> : null}
    </div>
  );
}

/** Settings › Updates: the version, what it brings, and whether it installs itself. */
export function UpdatesPage() {
  const { t } = useTranslation("updates");
  const instance = useInstanceUpdate().data ?? undefined;
  const app = useAppUpdate().state;
  const { next } = useUpdates();
  const current = instance?.next
    ? instance.current
    : (app?.current ?? instance?.current);
  if (current === undefined) return null;
  const shown = next?.highlights ?? instance?.highlights ?? [];
  const install = desktopBridge() !== undefined;
  const side = instance !== undefined || app?.updatable === true || install;
  return (
    <div className="flex flex-col gap-7">
      <VersionCard
        current={current}
        canSearch={instance?.updatable === "yes"}
      />
      {shown.length === 0 && !side ? (
        <ReleaseLinks />
      ) : (
        <div
          className={cn(
            "grid grid-cols-1 items-start gap-6",
            side && "lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-8",
          )}
        >
          <div className="flex flex-col gap-6">
            {shown.length === 0 ? (
              <ReleaseLinks />
            ) : (
              <section className="flex flex-col">
                <GroupHead
                  title={
                    next ? t("news") : t("page.newsOf", { version: current })
                  }
                />
                <div className="card card-pad flex flex-col gap-4">
                  <Highlights items={shown} />
                  <ReleaseLinks />
                </div>
              </section>
            )}
          </div>
          {side ? (
            <UpdateSettings instance={instance} app={app} install={install} />
          ) : null}
        </div>
      )}
    </div>
  );
}
