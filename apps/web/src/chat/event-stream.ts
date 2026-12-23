/** Before asking again: doubled at each refusal, up to half a minute. */
const firstWaitMs = 1_000;
const longestWaitMs = 30_000;

type Handlers = {
  onMessage: (data: string) => void;
  /** The stream is back: what was said meanwhile may be missing. */
  onBack: () => void;
  /** The server refused it: the session may be over. */
  onRefused: () => void;
};

/**
 * An event stream kept open. The browser reconnects by itself after a cut, but
 * gives up for good when the answer is an error, as a proxy sends while felis
 * restarts: it is then asked again here.
 */
export function openStream(url: () => string, handlers: Handlers): () => void {
  let source: EventSource;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wait = firstWaitMs;
  let cut = false;
  const connect = () => {
    const opened = new EventSource(url());
    source = opened;
    opened.onopen = () => {
      wait = firstWaitMs;
      if (cut) handlers.onBack();
      cut = false;
    };
    opened.onmessage = (message) => handlers.onMessage(message.data);
    opened.onerror = () => {
      cut = true;
      if (opened.readyState !== EventSource.CLOSED) return;
      handlers.onRefused();
      clearTimeout(timer);
      timer = setTimeout(connect, wait);
      wait = Math.min(wait * 2, longestWaitMs);
    };
  };
  connect();
  return () => {
    clearTimeout(timer);
    source.close();
  };
}
