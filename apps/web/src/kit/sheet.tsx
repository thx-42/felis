import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { skin } from "./hue.ts";
import { Icon } from "./icon.tsx";

/**
 * A sheet: it rises from the bottom of a phone and opens in the middle of a computer. Open as
 * long as it is mounted; Escape, the cross and a click beside it close it.
 *
 * It lives at the end of the page, so that the styles of the place it was opened from never
 * reach its content. Only that place's hue follows it.
 */
export function Sheet({
  title,
  label,
  wide = false,
  onClose,
  mayClose = () => true,
  children,
}: {
  /** Nothing, or a field, when the content brings its own heading: then give a `label`. */
  title?: ReactNode;
  label?: string;
  wide?: boolean;
  onClose: () => void;
  /** False keeps it open: something would be lost. */
  mayClose?: () => boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation("common");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [hue, setHue] = useState<number>();
  const place = useCallback((mark: HTMLElement | null) => {
    if (mark === null) return;
    const found = getComputedStyle(mark).getPropertyValue("--h").trim();
    setHue(found === "" ? undefined : Number(found));
  }, []);
  useEffect(() => {
    if (dialog.current?.open !== false) return;
    dialog.current.showModal();
    // Nothing is chosen yet: no ring on the cross. A field that asks for the focus keeps it.
    if (dialog.current.querySelector("[autofocus]") === null)
      dialog.current.focus();
  }, []);
  return (
    <>
      <span ref={place} hidden />
      {createPortal(
        // biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes a modal dialog
        <dialog
          ref={dialog}
          tabIndex={-1}
          aria-labelledby={label === undefined ? titleId : undefined}
          aria-label={label}
          className={cn("m-sheet", wide && "m-wide")}
          style={skin({ h: hue })}
          onCancel={(event) => {
            if (event.target === event.currentTarget && !mayClose())
              event.preventDefault();
          }}
          // A dialog opened inside this one closes without closing this one.
          onClose={(event) => event.target === event.currentTarget && onClose()}
          onClick={(event) => {
            if (event.target === event.currentTarget && mayClose()) onClose();
          }}
        >
          <div className="m-sh">
            <h2 id={titleId}>{title}</h2>
            <button
              type="button"
              className="m-round"
              aria-label={t("close")}
              onClick={() => mayClose() && onClose()}
            >
              <Icon name="x" />
            </button>
          </div>
          {children}
        </dialog>,
        document.body,
      )}
    </>
  );
}
