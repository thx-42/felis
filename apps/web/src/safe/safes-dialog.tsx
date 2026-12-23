import type { SafeView, SidebarMember } from "@felis/shared";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { isComposing } from "../lib/composing.ts";
import { CloseIcon } from "../ui/close-icon.tsx";
import { SafesManager } from "./safes-manager.tsx";

export function SafesDialog(props: {
  workspaceId: string;
  safes: SafeView[];
  members: SidebarMember[];
  onClose: () => void;
}) {
  const { t } = useTranslation("safe");
  const { onClose } = props;
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    panelRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !isComposing(event)) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [onClose]);
  return (
    <div className="absolute inset-0 z-30 grid place-items-center bg-bg/70 p-4">
      <section
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t("safes.title")}
        className="pop flex max-h-full w-[min(560px,100%)] flex-col overflow-hidden focus:outline-none"
      >
        <header className="flex h-[52px] flex-none items-center border-b border-line pl-5 pr-3">
          <h2 className="h2 flex-1">{t("safes.title")}</h2>
          <button
            type="button"
            className="icon-btn"
            aria-label={t("form.cancel")}
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-auto p-5">
          <SafesManager
            workspaceId={props.workspaceId}
            safes={props.safes}
            members={props.members}
          />
        </div>
      </section>
    </div>
  );
}
