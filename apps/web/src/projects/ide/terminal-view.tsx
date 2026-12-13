import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { terminalOptions, terminalTheme } from "./terminal-theme.ts";
import { terminalUrl } from "./terminal-url.ts";
import type { TerminalSender } from "./use-terminals.ts";

const encoder = new TextEncoder();

/**
 * xterm measures a cell once, with the font it finds: before the web font is
 * in, rows can collapse onto the first line. Measures again once it is loaded.
 */
function remeasureOnFont(term: Terminal, fitter: FitAddon): () => void {
  let disposed = false;
  void document.fonts
    .load(`${terminalOptions.fontSize}px "Geist Mono Variable"`)
    .then(() => {
      if (disposed) return;
      term.options.fontFamily = "monospace";
      term.options.fontFamily = terminalOptions.fontFamily ?? "monospace";
      fitter.fit();
    });
  return () => {
    disposed = true;
  };
}

/**
 * One xterm joined to a shell of the project by a WebSocket: keys go out as bytes,
 * output comes back as bytes, a new size goes out as a `resize` message.
 * `onConnected` gets a sender while the socket is open (« Lancer » types with it).
 */
export function TerminalView({
  workspaceId,
  projectId,
  visible,
  onConnected,
}: {
  workspaceId: string;
  projectId: string;
  visible: boolean;
  onConnected?: (sender: TerminalSender | null) => void;
}) {
  const { t } = useTranslation("projects");
  const host = useRef<HTMLDivElement>(null);
  const connected = useRef(onConnected);
  connected.current = onConnected;
  const [attempt, setAttempt] = useState(0);
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    const node = host.current;
    if (node === null) return;
    // `attempt` restarts the session: a new terminal and a new socket.
    void attempt;
    setEnded(false);
    const term = new Terminal(terminalOptions);
    const fitter = new FitAddon();
    term.loadAddon(fitter);
    term.open(node);
    const stopRemeasure = remeasureOnFont(term, fitter);
    const size = fitter.proposeDimensions() ?? { cols: 80, rows: 24 };
    const socket = new WebSocket(terminalUrl(workspaceId, projectId, size));
    socket.binaryType = "arraybuffer";
    socket.onmessage = (event: MessageEvent<ArrayBuffer>) =>
      term.write(new Uint8Array(event.data));
    const sender = (data: string) => socket.send(encoder.encode(data));
    socket.onopen = () => connected.current?.(sender);
    socket.onclose = () => {
      connected.current?.(null);
      setEnded(true);
    };
    const typed = term.onData((data) => {
      if (socket.readyState === WebSocket.OPEN) sender(data);
    });
    const resized = term.onResize(({ cols, rows }) => {
      if (socket.readyState !== WebSocket.OPEN) return;
      socket.send(JSON.stringify({ type: "resize", cols, rows }));
    });
    const observer = new ResizeObserver(() => {
      if (node.clientWidth > 0 && node.clientHeight > 0) fitter.fit();
    });
    observer.observe(node);
    return () => {
      stopRemeasure();
      observer.disconnect();
      typed.dispose();
      resized.dispose();
      socket.onopen = null;
      socket.onclose = null;
      connected.current?.(null);
      socket.close();
      term.dispose();
    };
  }, [workspaceId, projectId, attempt]);

  return (
    <div
      className={visible ? "relative min-h-0 flex-1" : "hidden"}
      style={{ background: terminalTheme.background }}
    >
      <div ref={host} className="absolute inset-0 px-3.5 pt-1" />
      {ended ? (
        <div className="absolute inset-0 grid place-items-center text-ink-2 text-sm">
          <button
            type="button"
            className="underline"
            onClick={() => setAttempt((n) => n + 1)}
          >
            {t("ide.terminal.reconnect")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
