import type RFB from "@novnc/novnc";
import { type RefObject, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";

/** X11 keysym of a character: Latin-1 as is, the rest as Unicode keysyms. */
export function keysymOf(codePoint: number): number {
  return codePoint >= 0x20 && codePoint <= 0xff
    ? codePoint
    : 0x01000000 | codePoint;
}

/** On a touch screen, an invisible field brings up the phone keyboard. */
export function TouchKeyboard({ rfb }: { rfb: RefObject<RFB | undefined> }) {
  const { t } = useTranslation("computer");
  const field = useRef<HTMLTextAreaElement>(null);
  return (
    <>
      <Button
        variant="secondary"
        className="absolute right-2 bottom-2 z-10 min-h-9 px-[13px]"
        onClick={() => field.current?.focus()}
      >
        {t("screen.keyboard")}
      </Button>
      <textarea
        ref={field}
        aria-label={t("screen.keyboardLabel")}
        className="absolute size-px opacity-0"
        autoCapitalize="off"
        autoCorrect="off"
        onInput={(event) => {
          const typed = event.currentTarget.value;
          event.currentTarget.value = "";
          for (const character of typed) {
            const codePoint = character.codePointAt(0);
            if (codePoint !== undefined) {
              rfb.current?.sendKey(keysymOf(codePoint), null);
            }
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Backspace") {
            event.preventDefault();
            rfb.current?.sendKey(0xff08, "Backspace");
          } else if (event.key === "Enter") {
            event.preventDefault();
            rfb.current?.sendKey(0xff0d, "Enter");
          }
        }}
      />
    </>
  );
}
