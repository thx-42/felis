import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn.ts";
import { MenuSelect } from "../../ui/menu-select.tsx";
import { Icon, paths } from "./icons.tsx";

function HistoryRow(props: {
  address: string;
  onAddress: (value: string) => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onGo: () => void;
}) {
  const { t } = useTranslation("projects");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    props.onGo();
  };
  return (
    <div className="m-flx m-code-browserhist">
      <button
        type="button"
        className="m-ig m-code-mini"
        aria-label={t("ide.browser.back")}
        title={t("ide.browser.back")}
        onClick={props.onBack}
      >
        <Icon d={paths.back} size={16} />
      </button>
      <button
        type="button"
        className="m-ig m-code-mini"
        aria-label={t("ide.browser.forward")}
        title={t("ide.browser.forward")}
        onClick={props.onForward}
      >
        <Icon d={paths.forward} size={16} />
      </button>
      <button
        type="button"
        className="m-ig m-code-mini"
        aria-label={t("ide.browser.reload")}
        title={t("ide.browser.reload")}
        onClick={props.onReload}
      >
        <Icon d={paths.refresh} size={16} />
      </button>
      <form onSubmit={submit} className="m-code-addressform">
        <input
          className="m-fld m-mono m-code-url"
          aria-label={t("ide.browser.address")}
          value={props.address}
          onChange={(event) => props.onAddress(event.target.value)}
          spellCheck={false}
        />
      </form>
    </div>
  );
}

function OptionsRow(props: {
  mobile: boolean;
  picking: boolean;
  port: number;
  ports: readonly number[];
  onMobile: (mobile: boolean) => void;
  onPick: () => void;
  onOpenTab: () => void;
  onPort: (port: number) => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <div className="m-flx m-code-browseropts">
      <span className="m-hint2">{t("ide.browser.port")}</span>
      <MenuSelect
        label={t("ide.browser.port")}
        side="bottom"
        className="m-code-pick m-code-pjpick"
        value={String(props.port)}
        onChange={(port) => props.onPort(Number(port))}
        options={props.ports.map((port) => ({
          id: String(port),
          label: String(port),
        }))}
      />
      <span className="m-gr" />
      <fieldset className="m-sgm">
        {[false, true].map((mobile) => (
          <button
            key={String(mobile)}
            type="button"
            className={cn(props.mobile === mobile && "m-on")}
            aria-label={t(mobile ? "ide.browser.phone" : "ide.browser.desktop")}
            title={t(mobile ? "ide.browser.phone" : "ide.browser.desktop")}
            aria-pressed={props.mobile === mobile}
            onClick={() => props.onMobile(mobile)}
          >
            <Icon d={mobile ? paths.phone : paths.browser} />
          </button>
        ))}
      </fieldset>
      <button
        type="button"
        className={cn("m-ig m-code-mini", props.picking && "m-on")}
        aria-label={t("ide.browser.pick")}
        aria-pressed={props.picking}
        title={props.picking ? t("ide.browser.picking") : t("ide.browser.pick")}
        onClick={props.onPick}
      >
        <Icon d={paths.pick} size={16} />
      </button>
      <button
        type="button"
        className="m-ig m-code-mini"
        aria-label={t("ide.browser.openTab")}
        title={t("ide.browser.openTab")}
        onClick={props.onOpenTab}
      >
        <Icon d={paths.external} size={16} />
      </button>
    </div>
  );
}

/** The preview's bar: history, address, port, phone width, pointing, new tab. */
export function PreviewToolbar(props: {
  address: string;
  mobile: boolean;
  picking: boolean;
  port: number;
  ports: readonly number[];
  onAddress: (value: string) => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onGo: () => void;
  onMobile: (mobile: boolean) => void;
  onPick: () => void;
  onOpenTab: () => void;
  onPort: (port: number) => void;
}) {
  return (
    <div className="m-code-browserbar">
      <HistoryRow {...props} />
      <OptionsRow {...props} />
    </div>
  );
}
