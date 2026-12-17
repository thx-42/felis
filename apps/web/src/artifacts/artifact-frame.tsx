import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  answerCall,
  type BridgeCall,
  bridgeCapabilityOf,
  bridgeInbound,
  failureOf,
  type PageProblem,
} from "./bridge-host.ts";

/** What an artifact's page may do in its frame, as its policy says (D-120). */
const sandboxed =
  "allow-scripts allow-forms allow-modals allow-downloads allow-popups allow-popups-to-escape-sandbox";

const readsOnly = (call: BridgeCall) =>
  ["storage.get", "storage.list", "api"].includes(call.method);

function viewerTheme(): "light" | "dark" {
  const chosen = document.documentElement.dataset.theme;
  if (chosen === "light" || chosen === "dark") return chosen;
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

/**
 * An artifact's page, and the other end of its bridge: storage calls go to
 * the server, or stay in this browser for a visitor's own data.
 */
export function ArtifactFrame({
  src,
  slug,
  title,
  signedIn,
  className = "",
  onProblem,
  still = false,
  onFrame,
}: {
  src: string;
  slug: string;
  title: string;
  signedIn: boolean;
  className?: string;
  /** Told each error the page meets, for a human to hand to the agent. */
  onProblem?: (problem: PageProblem) => void;
  /** A thumbnail: it shows its data, and neither asks, writes nor opens. */
  still?: boolean;
  /** Told the page's window: as soon as it exists, and on each load. */
  onFrame?: (frame: Window | null) => void;
}) {
  const { t } = useTranslation("artifacts");
  const frame = useRef<HTMLIFrameElement>(null);
  const token = useMemo(() => bridgeCapabilityOf(src), [src]);
  // A page may speak before its frame says it loaded: its window is told first.
  useEffect(() => onFrame?.(frame.current?.contentWindow ?? null), [onFrame]);
  useEffect(() => {
    const listen = (event: MessageEvent) => {
      const page = frame.current?.contentWindow;
      if (!page || event.source !== page || event.origin !== "null") return;
      const inbound = bridgeInbound(event.data, token);
      if (!inbound) return;
      if (inbound.kind === "problem") {
        onProblem?.(inbound.problem);
        return;
      }
      const call = inbound.call;
      if (still && !readsOnly(call)) return;
      const reply = (answer: { value?: unknown; error?: string }) =>
        page.postMessage(
          { felis: "reply", token, id: call.id, ...answer },
          "*",
        );
      answerCall(slug, signedIn, call, still).then(
        (value) => reply({ value }),
        (error: unknown) =>
          reply({ error: failureOf(error) || t("bridge.failed") }),
      );
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, [slug, signedIn, t, onProblem, still, token]);
  return (
    <iframe
      ref={frame}
      src={src}
      title={title}
      sandbox={still ? "allow-scripts" : sandboxed}
      {...(still && { tabIndex: -1 })}
      onLoad={() => {
        const page = frame.current?.contentWindow;
        onFrame?.(page ?? null);
        if (page && token !== undefined) {
          page.postMessage(
            { felis: "theme", token, theme: viewerTheme() },
            "*",
          );
        }
      }}
      className={`block h-full w-full border-0 bg-white ${className}`}
    />
  );
}
