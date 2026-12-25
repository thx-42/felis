import type { InstanceUpdate, UpdateState } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FelisCat } from "../avatar/felis-cat.tsx";
import { desktopBridge } from "../desktop/bridge.ts";
import { Dither } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import { Button } from "../ui/button.tsx";
import { Highlights } from "../updates/highlights.tsx";
import {
  useAppUpdate,
  useInstanceActions,
  useInstanceUpdate,
} from "../updates/queries.ts";
import { useUpdates } from "../updates/use-updates.ts";
import { ChannelRow } from "./channel-row.tsx";
import { GroupHead } from "./kit.tsx";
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
      <FelisCat size={56} />
      <div className="m-gr">
        <h2>
          {next
            ? t("page.ready", { version: next.version })
            : t("page.upToDate")}
        </h2>
        <p>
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
    <div className="m-pan m-ver">
      <Dither />
      <div className="m-flx flex-wrap">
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
        <p role="alert" className="m-err">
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
    <Row
      title={t("page.auto")}
      text={hint}
      aside={<Switch label={t("page.auto")} checked={on} onChange={onChange} />}
    />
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
        <p className="m-none">{t(`page.${instance.updatable}`)}</p>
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
    <>
      {hasSettings ? (
        <div className="m-box">
          <Auto instance={instance} app={app} />
          <Channels instance={instance} app={app} />
        </div>
      ) : null}
      {install ? <InstallRow /> : null}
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
  const install = desktopBridge() !== undefined;
  const side = instance !== undefined || app?.updatable === true || install;
  return (
    <div>
      <VersionCard
        current={current}
        canSearch={instance?.updatable === "yes"}
      />
      {shown.length === 0 ? null : (
        <section>
          <GroupHead
            title={next ? t("news") : t("page.newsOf", { version: current })}
          />
          <div className="m-pan">
            <Highlights items={shown} />
          </div>
        </section>
      )}
      {side ? (
        <UpdateSettings instance={instance} app={app} install={install} />
      ) : null}
      <ReleaseLinks />
    </div>
  );
}
