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
import { InstallRow, ReleaseLinks } from "./release-links.tsx";
import { Section } from "./section.tsx";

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
    <div
      className={cn(
        "flex flex-wrap items-center gap-5 p-6",
        next ? "glow" : "card",
      )}
    >
      <span className="grid size-16 flex-none place-items-center rounded-[18px] bg-raised">
        <FelisCat size={44} />
      </span>
      <div className="min-w-0 flex-[1_1_200px]">
        <h3 className="font-semibold text-xl tracking-tight">
          {next
            ? t("page.ready", { version: next.version })
            : t("page.upToDate")}
        </h3>
        <p className="text-ink-2 text-sm">
          {next
            ? t("page.youHave", { version: current })
            : t("page.version", { version: current })}
        </p>
      </div>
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
      {actions.failed || desktop.failed || updates.failed ? (
        <p role="alert" className="basis-full text-danger text-sm">
          {t("error")}
        </p>
      ) : null}
    </div>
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
    <label className="card flex min-h-[60px] items-center gap-3.5 px-[18px] py-3.5 text-sm">
      <span className="flex-1">
        <span className="block font-medium">{t("page.auto")}</span>
        <span className="text-ink-2">{hint}</span>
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
        <p className="card px-[18px] py-3.5 text-ink-2 text-sm">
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
  return (
    <div className="flex flex-col gap-6">
      <h2 className="h1">{t("page.title")}</h2>
      <VersionCard
        current={current}
        canSearch={instance?.updatable === "yes"}
      />
      {shown.length === 0 ? null : (
        <Section
          title={next ? t("news") : t("page.newsOf", { version: current })}
        >
          <div className="px-1">
            <Highlights items={shown} />
          </div>
        </Section>
      )}
      <Auto instance={instance} app={app} />
      <Channels instance={instance} app={app} />
      {desktopBridge() === undefined ? null : <InstallRow />}
      <ReleaseLinks />
    </div>
  );
}
