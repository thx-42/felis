import { FocusScope } from "@radix-ui/react-focus-scope";
import { cloneElement, type KeyboardEvent, type ReactElement } from "react";

/** The dialog itself is focused, not a field: on a phone that opens no keyboard. */
function focusDialog(event: Event): void {
  event.preventDefault();
  (event.currentTarget as HTMLElement).focus();
}

/** Radix loops from the edges, not from the dialog itself: do not leave backwards. */
function stayInside(event: KeyboardEvent<HTMLElement>): void {
  if (event.key !== "Tab" || !event.shiftKey) return;
  if (event.target === event.currentTarget) event.preventDefault();
}

type Keys = { onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void };

/**
 * Focuses a dialog drawn over part of the page, keeps Tab inside it and gives
 * the focus back when it closes.
 */
export function DialogFocus({ children }: { children: ReactElement<Keys> }) {
  const own = children.props.onKeyDown;
  return (
    <FocusScope asChild loop onMountAutoFocus={focusDialog}>
      {cloneElement(children, {
        // FocusScope keeps `onKeyDown` to itself: it goes on the dialog.
        onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
          stayInside(event);
          own?.(event);
        },
      })}
    </FocusScope>
  );
}
