import type { Panel, PanelMac } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { defaultAppearance } from "../avatar/cat.ts";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { Button } from "../ui/button.tsx";
import { Done, Next, Working } from "./activity.tsx";
import { AskBox } from "./ask-box.tsx";
import { hourOf, since } from "./clock.ts";
import { Icon } from "./icons.tsx";
import { Limits } from "./limits.tsx";
import { macPanel, useMacState, useMacWindow } from "./mac.ts";
import { Needs } from "./needs.tsx";
import { openPage } from "./open.ts";
import { usePanel } from "./queries.ts";
import "./panel.css";

/** felis's own face: the periwinkle cat of the app's icon. */
function Logo({ size }: { size: number }) {
  const appearance = defaultAppearance("felis", "agent");
  return (
    <CatAvatar
      seed="felis"
      kind="agent"
      appearance={{ ...appearance, hue: 275 }}
      size={size}
    />
  );
}

function Header({
  host,
  data,
  screen,
  lost,
}: {
  host: string;
  data: Panel | undefined;
  screen: PanelMac["screen"];
  lost: boolean;
}) {
  const { t } = useTranslation("panel");
  const count = data?.working.length ?? 0;
  const status = () => {
    if (lost) return t("offline");
    if (screen) return t("usesScreen", { name: screen.agent });
    return count > 0 ? t("atWork", { count }) : t("online");
  };
  const dot = lost ? "off" : screen ? "busy" : "";
  return (
    <header className="panel-header">
      <i className="fade fade-down o-15" aria-hidden="true" />
      <span className="panel-logo">
        <Logo size={22} />
      </span>
      <div className="panel-text">
        <b>{host}</b>
        <span className="panel-status">
          <i className={`dot ${dot}`} />
          {status()}
        </span>
      </div>
      <button
        type="button"
        className="icon-btn"
        aria-label={t("openFelis")}
        title={t("openFelis")}
        onClick={() => openPage("/")}
      >
        <Icon name="open" />
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={t("more")}
        title={t("more")}
        onClick={() => void macPanel()?.menu()}
      >
        <Icon name="more" />
      </button>
    </header>
  );
}

function ScreenInUse({ screen }: { screen: NonNullable<PanelMac["screen"]> }) {
  const { t } = useTranslation("panel");
  return (
    <div className="panel-live">
      <div className="panel-text">
        <b>
          {screen.app === null
            ? t("usesScreen", { name: screen.agent })
            : t("usesApp", { name: screen.agent, app: screen.app })}
        </b>
        <span>{since(screen.startedAt)}</span>
      </div>
      <Button
        variant="danger"
        size="sm"
        onClick={() => void macPanel()?.stopScreen()}
      >
        {t("stop")}
      </Button>
    </div>
  );
}

function Calm({ next }: { next: Panel["next"] }) {
  const { t } = useTranslation("panel");
  return (
    <div className="panel-calm">
      <span className="panel-big">
        <Logo size={64} />
      </span>
      <b>{t("calm")}</b>
      <span>
        {next ? t("nextAt", { time: hourOf(next.start) }) : t("allDone")}
      </span>
    </div>
  );
}

function Footer({ mac }: { mac: PanelMac }) {
  const { t } = useTranslation("panel");
  return (
    <footer className="panel-footer">
      <span className="chip">
        <Icon name="folder" />
        {t("folders", { count: mac.folders })}
      </span>
      <span className="chip">
        <Icon name="screen" />
        {mac.screen
          ? t("screenBy", { name: mac.screen.agent })
          : t("screenFree")}
      </span>
    </footer>
  );
}

/** The Mac app's menu-bar panel (D-252), for the signed-in person. */
export function PanelPage() {
  const page = useMacWindow();
  const mac = useMacState();
  const panel = usePanel();
  const data = panel.data;
  const quiet = data && data.needs.length === 0 && data.working.length === 0;
  return (
    <div className="panel" ref={page}>
      <Header
        host={mac?.host ?? window.location.host}
        data={data}
        screen={mac?.screen ?? null}
        lost={panel.isError}
      />
      <div className="panel-body">
        {mac?.screen ? <ScreenInUse screen={mac.screen} /> : null}
        <AskBox />
        {data ? (
          <>
            <Needs needs={data.needs} />
            <Working working={data.working} />
            {quiet ? (
              <>
                <Calm next={data.next} />
                <Done done={data.done} />
              </>
            ) : (
              <Next next={data.next} />
            )}
          </>
        ) : null}
        <Limits />
      </div>
      {mac ? <Footer mac={mac} /> : null}
    </div>
  );
}
