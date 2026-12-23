import { type RefObject, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn.ts";
import { errorText } from "../../settings/errors.ts";
import { PreviewToolbar } from "./browser-toolbar.tsx";
import {
  elementNote,
  type PreviewMessage,
  previewMessageSchema,
} from "./preview-bridge.ts";
import { useProjectPreview } from "./preview-queries.ts";
import { useProjectPorts } from "./run-queries.ts";

type Ids = { workspaceId: string; projectId: string };
type Command = "back" | "forward" | "reload" | "pick" | "cancelPick";

const FALLBACK_PORT = 5173;

/** The page's own messages, from its separate origin and its own frame (D-170). */
function usePreviewMessages(input: {
  frame: RefObject<HTMLIFrameElement | null>;
  origin: string | undefined;
  onMessage: (message: PreviewMessage) => void;
}) {
  const latest = useRef(input.onMessage);
  useEffect(() => {
    latest.current = input.onMessage;
  });
  useEffect(() => {
    const origin = input.origin;
    if (origin === undefined) return;
    const receive = (event: MessageEvent) => {
      const frame = input.frame.current;
      if (frame === null || event.source !== frame.contentWindow) return;
      if (event.origin !== origin) return;
      const parsed = previewMessageSchema.safeParse(event.data);
      if (parsed.success) latest.current(parsed.data);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [input.origin, input.frame]);
}

/** The relayed preview: its port, its frame address and where the page is. */
function usePreviewSession(workspaceId: string, projectId: string) {
  const ports = useProjectPorts(workspaceId, projectId, true);
  const preview = useProjectPreview(workspaceId, projectId);
  const started = useRef(false);
  const [port, setPort] = useState<number | undefined>(undefined);
  const [src, setSrc] = useState<string | undefined>(undefined);
  const [path, setPath] = useState("/");
  const [address, setAddress] = useState("/");
  const [located, setLocated] = useState(false);
  const list = ports.data?.ports.map((entry) => entry.port) ?? [];
  const chosen = port ?? list[0] ?? FALLBACK_PORT;
  const options = list.includes(chosen) ? list : [chosen, ...list];
  const origin = preview.data?.origin;

  // A new preview (first open, another port, reload) resets the frame.
  useEffect(() => {
    if (preview.data === undefined) return;
    setSrc(preview.data.url);
    setPath("/");
    setAddress("/");
    setLocated(false);
  }, [preview.data]);

  // The first preview opens once the ports are known (or failed: 5173).
  useEffect(() => {
    if (started.current) return;
    if (ports.data === undefined && !ports.isError) return;
    started.current = true;
    preview.mutate(chosen);
  }, [ports.data, ports.isError, chosen, preview]);

  return {
    preview,
    src,
    path,
    address,
    setAddress,
    setPath,
    setSrc,
    setLocated,
    chosen,
    options,
    origin,
    located,
    setPort,
  };
}

function sendPreview(
  frame: HTMLIFrameElement | null,
  origin: string | undefined,
  command: Command,
): boolean {
  const target = frame?.contentWindow;
  if (!target || origin === undefined) return false;
  target.postMessage({ source: "felis", type: command }, origin);
  return true;
}

function usePreview(
  workspaceId: string,
  projectId: string,
  onElement: (text: string, label: string) => void,
) {
  const { t } = useTranslation("projects");
  const session = usePreviewSession(workspaceId, projectId);
  const [mobile, setMobile] = useState(false);
  const [picking, setPicking] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const { origin } = session;

  const send = (command: Command): boolean =>
    sendPreview(frame.current, origin, command);
  const go = (next: string) => {
    if (origin === undefined || !next.startsWith("/")) return;
    session.setPath(next);
    session.setAddress(next);
    session.setSrc(origin + next);
    session.setLocated(false);
  };
  const reload = () => {
    if (session.located) {
      send("reload");
      return;
    }
    session.preview.mutate(session.chosen);
  };
  const changePort = (next: number) => {
    session.setPort(next);
    session.preview.mutate(next);
  };
  const openTab = () => {
    if (origin !== undefined)
      window.open(origin + session.path, "_blank", "noopener");
  };
  usePreviewMessages({
    frame,
    origin,
    onMessage: (message) => {
      switch (message.type) {
        case "location":
          session.setPath(message.path);
          session.setAddress(message.path);
          session.setLocated(true);
          break;
        case "picked":
          setPicking(false);
          onElement(elementNote(message.element, t), message.element.selector);
          break;
        case "pickCancelled":
          setPicking(false);
          break;
      }
    },
  });
  const pick = () => {
    if (!send(picking ? "cancelPick" : "pick")) return;
    setPicking(!picking);
  };
  return {
    session,
    frame,
    mobile,
    setMobile,
    picking,
    send,
    go,
    reload,
    changePort,
    openTab,
    pick,
  };
}

/** The project's preview in a frame on another origin (D-170). */
export function BrowserView(
  props: Ids & { onElement: (text: string, label: string) => void },
) {
  const { t } = useTranslation("projects");
  const preview = usePreview(
    props.workspaceId,
    props.projectId,
    props.onElement,
  );
  const { session } = preview;
  return (
    <>
      <PreviewToolbar
        address={session.address}
        mobile={preview.mobile}
        picking={preview.picking}
        port={session.chosen}
        ports={session.options}
        onAddress={session.setAddress}
        onBack={() => preview.send("back")}
        onForward={() => preview.send("forward")}
        onReload={preview.reload}
        onGo={() => preview.go(session.address)}
        onMobile={preview.setMobile}
        onPick={preview.pick}
        onOpenTab={preview.openTab}
        onPort={preview.changePort}
      />
      {preview.picking ? (
        <p className="px-2.5 py-1 text-xs text-ink-3">
          {t("ide.browser.picking")}
        </p>
      ) : null}
      {session.preview.isError ? (
        <p role="alert" className="px-3 py-2 text-danger text-sm">
          {errorText(session.preview.error)}
        </p>
      ) : null}
      {session.src === undefined ? null : (
        <div
          className={cn(
            "min-h-0 flex-1 overflow-hidden bg-white",
            preview.mobile && "flex justify-center",
          )}
        >
          <iframe
            ref={preview.frame}
            src={session.src}
            title={t("ide.browser.frameTitle")}
            sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-modals allow-downloads"
            allow="clipboard-write"
            className={cn(
              "h-full border-0",
              preview.mobile ? "w-[390px]" : "w-full",
            )}
          />
        </div>
      )}
    </>
  );
}
