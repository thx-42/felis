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
    <div className="flex items-center gap-1">
      <button
        type="button"
        className="icon-btn size-7"
        aria-label={t("ide.browser.back")}
        onClick={props.onBack}
      >
        <Icon d={paths.back} size={16} />
      </button>
      <button
        type="button"
        className="icon-btn size-7"
        aria-label={t("ide.browser.forward")}
        onClick={props.onForward}
      >
        <Icon d={paths.forward} size={16} />
      </button>
      <button
        type="button"
        className="icon-btn size-7"
        aria-label={t("ide.browser.reload")}
        onClick={props.onReload}
      >
        <Icon d={paths.refresh} size={16} />
      </button>
      <form onSubmit={submit} className="mx-1 flex min-w-0 flex-1">
        <input
          className="input mono h-[30px] min-w-0 flex-1 px-2.5 text-[12.5px]"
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
    <div className="flex items-center gap-1.5">
      <div className="flex items-center gap-1.5 text-xs text-ink-3">
        {t("ide.browser.port")}
        <MenuSelect
          label={t("ide.browser.port")}
          side="bottom"
          value={String(props.port)}
          onChange={(port) => props.onPort(Number(port))}
          options={props.ports.map((port) => ({
            id: String(port),
            label: String(port),
          }))}
        />
      </div>
      <span className="flex-1" />
      <div className="seg p-0.5">
        {[false, true].map((mobile) => (
          <button
            key={String(mobile)}
            type="button"
            className={cn("h-6 px-[7px]", props.mobile === mobile && "on")}
            aria-label={t(mobile ? "ide.browser.phone" : "ide.browser.desktop")}
            aria-pressed={props.mobile === mobile}
            onClick={() => props.onMobile(mobile)}
          >
            <Icon d={mobile ? paths.phone : paths.browser} />
          </button>
        ))}
      </div>
      <button
        type="button"
        className={cn("icon-btn size-7", props.picking && "bg-raised text-ink")}
        aria-label={t("ide.browser.pick")}
        aria-pressed={props.picking}
        title={props.picking ? t("ide.browser.picking") : t("ide.browser.pick")}
        onClick={props.onPick}
      >
        <Icon d={paths.pick} size={16} />
      </button>
      <button
        type="button"
        className="icon-btn size-7"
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
    <div className="flex flex-none flex-col gap-1 border-b border-line px-2.5 py-1.5">
      <HistoryRow {...props} />
      <OptionsRow {...props} />
    </div>
  );
}
