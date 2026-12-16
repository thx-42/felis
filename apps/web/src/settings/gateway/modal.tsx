import { type ReactNode, useEffect, useRef } from "react";
import { cn } from "../../lib/cn.ts";

/**
 * A modal dialog on the whole screen, as FormDialog: the native `<dialog>`
 * keeps focus inside and closes on Escape.
 */
export function GatewayDialog({
  label,
  narrow = false,
  onClose,
  children,
}: {
  label: string;
  narrow?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog.current?.open === false) dialog.current.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onClose={(event) => event.target === event.currentTarget && onClose()}
      className={cn(
        "pop relative m-auto max-h-[92dvh] overflow-hidden rounded-xl border-line-2 bg-panel p-0 text-ink backdrop:bg-black/60",
        narrow
          ? "w-[min(520px,calc(100vw-32px))]"
          : "w-[min(880px,calc(100vw-32px))]",
      )}
    >
      {children}
    </dialog>
  );
}
