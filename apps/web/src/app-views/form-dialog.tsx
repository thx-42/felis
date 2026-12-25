import { type ReactNode, useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { onPhone } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { useOnce } from "../lib/use-once.ts";
import { Button } from "../ui/button.tsx";

export const fieldClass = "input max-md:min-h-[var(--touch)]";

/** Fields side by side where there is room; `fullRow` takes the whole line. */
export const fieldGrid = "grid gap-x-[13px] gap-y-[13px] sm:grid-cols-2";
export const fullRow = "sm:col-span-2";

/** The keys of a form: another action, giving up, then sending. */
function Keys({
  danger,
  extra,
  cancelLabel,
  submitLabel,
  disabled,
  onClose,
}: {
  danger: boolean;
  extra: ReactNode;
  cancelLabel: string;
  submitLabel: string;
  disabled: boolean;
  onClose: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 pt-[5px]">
      <span className={cn("mr-auto", extra && "max-sm:w-full")}>{extra}</span>
      <Button variant="ghost" onClick={onClose}>
        {cancelLabel}
      </Button>
      <Button
        type="submit"
        variant={danger ? "danger" : "accent"}
        disabled={disabled}
      >
        {submitLabel}
      </Button>
    </div>
  );
}

/** A modal form, open as long as it is mounted. */
export function FormDialog({
  title,
  submitLabel,
  danger = false,
  canSubmit = true,
  wide = false,
  large = false,
  single = false,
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
  /** One wide key at the foot; the cross is enough to give up. */
  single?: boolean;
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
    if (dialog.current?.open !== false) return;
    dialog.current.showModal();
    // Ready to be written in; on a phone the keyboard waits for a tap.
    const field = onPhone()
      ? null
      : dialog.current.querySelector<HTMLElement>("form :is(input, textarea)");
    (field ?? dialog.current).focus();
  }, []);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes a dialog.
    <dialog
      ref={dialog}
      // A dialog opened inside this one closes without closing this one.
      onClose={(event) => event.target === event.currentTarget && onClose()}
      tabIndex={-1}
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={cn("m-sheet", wide && "m-wide", large && "m-large")}
    >
      <div className="m-sh">
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          className="m-round"
          aria-label={t("org.close")}
          onClick={onClose}
        >
          <Icon name="x" />
        </button>
      </div>
      <form
        className="flex flex-col gap-[13px]"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit && !state.isPending) once(onSubmit);
        }}
      >
        {children}
        {single ? (
          <button
            type="submit"
            className="m-bt m-go w-full"
            disabled={state.isPending || !canSubmit}
          >
            {state.isPending ? t("form.pending") : submitLabel}
          </button>
        ) : (
          <Keys
            {...{ danger, extra, onClose }}
            cancelLabel={cancelLabel ?? t("form.cancel")}
            submitLabel={state.isPending ? t("form.pending") : submitLabel}
            disabled={state.isPending || !canSubmit}
          />
        )}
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
