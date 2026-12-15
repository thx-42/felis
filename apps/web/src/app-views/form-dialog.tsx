import { type ReactNode, useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { useOnce } from "../lib/use-once.ts";
import { Button } from "../ui/button.tsx";
import { DitherCorner } from "../ui/dither-corner.tsx";

export const fieldClass = "input max-md:min-h-[var(--touch)]";

/** Fields side by side where there is room; `fullRow` takes the whole line. */
export const fieldGrid = "grid gap-x-4 gap-y-3.5 sm:grid-cols-2";
export const fullRow = "sm:col-span-2";

/** A modal form, open as long as it is mounted. */
export function FormDialog({
  title,
  submitLabel,
  danger = false,
  canSubmit = true,
  wide = false,
  large = false,
  extra,
  cancelLabel,
  state,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  submitLabel: string;
  danger?: boolean;
  canSubmit?: boolean;
  /** For forms with more than a name or two. */
  wide?: boolean;
  /** For forms in tabs, with a column of them on the left. */
  large?: boolean;
  /** Another action of the form, at the left of its buttons. */
  extra?: ReactNode;
  /** The quiet button that closes the dialog; « Annuler » by default. */
  cancelLabel?: string;
  state: { isPending: boolean; error: Error | null };
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation("rooms");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const once = useOnce();

  useEffect(() => {
    if (dialog.current?.open === false) dialog.current.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      // A dialog opened inside this one closes without closing this one.
      onClose={(event) => event.target === event.currentTarget && onClose()}
      aria-labelledby={titleId}
      className={cn(
        "pop relative m-auto max-h-[92dvh] overflow-y-auto overflow-x-hidden rounded-xl p-0 text-ink backdrop:bg-bg/70 backdrop:backdrop-blur-[2px]",
        large
          ? "w-[min(94vw,880px)]"
          : wide
            ? "w-[min(92vw,720px)]"
            : "w-[min(92vw,540px)]",
      )}
    >
      <DitherCorner />
      <form
        className="relative flex flex-col gap-4 px-7 py-6 max-sm:px-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit && !state.isPending) once(onSubmit);
        }}
      >
        <h2 id={titleId} className="h1">
          {title}
        </h2>
        {children}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <span className={cn("mr-auto", extra && "max-sm:w-full")}>
            {extra}
          </span>
          <Button variant="ghost" onClick={onClose}>
            {cancelLabel ?? t("form.cancel")}
          </Button>
          <Button
            type="submit"
            variant={danger ? "danger" : "accent"}
            disabled={state.isPending || !canSubmit}
          >
            {state.isPending ? t("form.pending") : submitLabel}
          </Button>
        </div>
        {state.error === null ? null : (
          <p role="alert" className="text-xs text-danger">
            {state.error.message}
          </p>
        )}
      </form>
    </dialog>
  );
}

/** A name being typed: a thread, a room or a category. */
export function NameField({
  label,
  value,
  onChange,
  maxLength = 64,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
}) {
  return (
    <input
      aria-label={label}
      placeholder={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      maxLength={maxLength}
      autoComplete="off"
      className={fieldClass}
    />
  );
}
