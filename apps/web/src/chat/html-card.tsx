import { type HtmlCard, htmlSendMaxLength, messageSchema } from "@felis/shared";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { ApiError, api } from "../lib/api.ts";

/** What a page may say to felis; anything else is ignored. */
const pageMessageSchema = z.discriminatedUnion("felis", [
  z.object({ felis: z.literal("send"), text: z.string() }),
  z.object({ felis: z.literal("height"), height: z.number() }),
]);

const themeTokens = [
  "--bg",
  "--surface",
  "--sunken",
  "--raised",
  "--ink",
  "--ink-2",
  "--ink-3",
  "--muted",
  "--line",
  "--line-2",
  "--accent",
  "--accent-ink",
  "--accent-soft",
  "--ok",
  "--warn",
  "--danger",
  "--font-text",
  "--r-sm",
];

/** A page may send one message a second (D-047). */
const sendGapMs = 1000;

function themeVars(): Record<string, string> {
  const style = getComputedStyle(document.documentElement);
  return Object.fromEntries(
    themeTokens.map((name) => [name, style.getPropertyValue(name).trim()]),
  );
}

/** Clamped so a page can neither vanish nor swallow the thread. */
export function frameHeight(height: number): number {
  return Math.min(Math.max(Math.ceil(height), 48), 1200);
}

function useSend(messageId: string) {
  const { t } = useTranslation("chat");
  const last = useRef(0);
  const [status, setStatus] = useState<string | undefined>(undefined);
  async function send(text: string): Promise<void> {
    const now = Date.now();
    const trimmed = text.trim();
    if (now - last.current < sendGapMs || trimmed === "") return;
    if (trimmed.length > htmlSendMaxLength) {
      setStatus(t("htmlCard.tooLong", { max: htmlSendMaxLength }));
      return;
    }
    last.current = now;
    try {
      await api(
        `/api/messages/${encodeURIComponent(messageId)}/ui-action`,
        messageSchema,
        {
          body: { action: "send", context: { text: trimmed } },
        },
      );
      setStatus(t("htmlCard.sent"));
    } catch (failure) {
      setStatus(
        failure instanceof ApiError
          ? failure.message
          : t("htmlCard.sendFailed"),
      );
    }
  }
  return { status, send };
}

/** Free HTML from an agent, in a sandboxed frame served by felis (D-047). */
export function HtmlCardView({
  card,
  messageId,
}: {
  card: HtmlCard;
  messageId: string;
}) {
  const { t } = useTranslation("chat");
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(160);
  const { status, send } = useSend(messageId);
  const sendRef = useRef(send);
  sendRef.current = send;

  useEffect(() => {
    function onMessage(event: MessageEvent): void {
      if (event.source !== frame.current?.contentWindow) return;
      const parsed = pageMessageSchema.safeParse(event.data);
      if (!parsed.success) return;
      if (parsed.data.felis === "height") {
        setHeight(frameHeight(parsed.data.height));
      } else {
        void sendRef.current(parsed.data.text);
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return (
    <section className="mt-[5px] grid w-full gap-[5px]">
      {card.title === undefined ? null : (
        <p className="font-semibold">{card.title}</p>
      )}
      <iframe
        ref={frame}
        title={card.title ?? t("htmlCard.pageTitle")}
        src={`/api/messages/${encodeURIComponent(messageId)}/page`}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        // The border is drawn inside the height.
        style={{ height: height + 2 }}
        className="w-full max-w-3xl rounded-[16px] border border-line bg-surface"
        onLoad={() =>
          frame.current?.contentWindow?.postMessage(
            { felis: "theme", vars: themeVars() },
            "*",
          )
        }
      />
      {status === undefined ? null : (
        <p role="status" className="m-cdone">
          {status}
        </p>
      )}
    </section>
  );
}
