import type RFB from "@novnc/novnc";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { TouchKeyboard } from "./touch-keyboard.tsx";

type Link = "connecting" | "live" | "closed";

/**
 * The computer's screen, live. Input reaches it only while the human holds
 * the computer (`control`).
 */
export function Screen(props: {
  url: string;
  control: boolean;
  className?: string;
}) {
  // A new key reconnects from scratch.
  const [attempt, setAttempt] = useState(0);
  return (
    <ScreenView
      key={attempt}
      {...props}
      onReconnect={() => setAttempt((value) => value + 1)}
    />
  );
}

function ScreenView({
  url,
  control,
  className = "",
  onReconnect,
}: {
  url: string;
  control: boolean;
  className?: string;
  onReconnect: () => void;
}) {
  const { t } = useTranslation("computer");
  const target = useRef<HTMLDivElement>(null);
  const rfb = useRef<RFB | undefined>(undefined);
  const [link, setLink] = useState<Link>("connecting");
  const [coarse] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(pointer: coarse)").matches,
  );
  const controlRef = useRef(control);

  useEffect(() => {
    const node = target.current;
    if (node === null) return;
    let closed = false;
    // noVNC reads the browser when it loads: only once a screen is shown.
    import("@novnc/novnc")
      .then(({ default: Client }) => {
        if (closed) return;
        const client = new Client(node, url);
        client.scaleViewport = true;
        client.background = "transparent";
        client.viewOnly = !controlRef.current;
        client.addEventListener("connect", () => setLink("live"));
        client.addEventListener("disconnect", () => setLink("closed"));
        rfb.current = client;
      })
      .catch(() => setLink("closed"));
    return () => {
      closed = true;
      rfb.current?.disconnect();
      rfb.current = undefined;
    };
  }, [url]);

  useEffect(() => {
    controlRef.current = control;
    if (rfb.current) rfb.current.viewOnly = !control;
  }, [control]);

  return (
    <div className={`relative bg-bg ${className}`}>
      <div ref={target} className="absolute inset-0" />
      {link === "live" ? null : (
        <div className="absolute inset-0 grid place-items-center text-ink-2 text-sm">
          {link === "connecting" ? (
            t("screen.connecting")
          ) : (
            <button type="button" className="underline" onClick={onReconnect}>
              {t("screen.reconnect")}
            </button>
          )}
        </div>
      )}
      {control && coarse ? <TouchKeyboard rfb={rfb} /> : null}
    </div>
  );
}
