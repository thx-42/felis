import { A2uiSurface, MarkdownComponentContext } from "@a2ui/react";
import { type ActionPayload, MessageProcessor } from "@a2ui/web_core";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import {
  type AiSettings,
  a2uiMessages,
  messageSchema,
  plainLabel,
  type UiCard,
} from "@felis/shared";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, api } from "../lib/api.ts";
import { useAiSettings } from "../settings/ai-queries.ts";
import { Markdown } from "./markdown.tsx";
import { useMentionSpace } from "./mentions.tsx";
import "@material-symbols/font-400/outlined.css";
import { CardPan } from "./card-pan.tsx";
import "./ui-card.css";

// The React package's own prop type avoids the zod 3 / zod 4 type clash.
type A2uiSurfaceModel = Parameters<typeof A2uiSurface>[0]["surface"];

function UiMarkdown({ markdown }: { markdown: string }) {
  return <Markdown text={markdown} />;
}

type Built = { processor: MessageProcessor } | "failed" | undefined;

/** The A2UI processor of one card, made and disposed with the component. */
function useProcessor(
  card: UiCard,
  messageId: string,
  onAction: (payload: ActionPayload) => Promise<void>,
): Built {
  const [built, setBuilt] = useState<Built>(undefined);
  const actionRef = useRef(onAction);
  actionRef.current = onAction;
  useEffect(() => {
    const processor = new MessageProcessor([basicCatalog], (payload) =>
      actionRef.current(payload),
    );
    try {
      const surface = { surfaceId: messageId, catalogId: basicCatalog.id };
      processor.processMessages(a2uiMessages(card, surface));
    } catch {
      // Malformed components must not break the thread: the card says so.
      processor.dispose();
      setBuilt("failed");
      return undefined;
    }
    setBuilt({ processor });
    return () => processor.dispose();
  }, [card, messageId]);
  return built;
}

export function UiCardView({
  card,
  messageId,
  look,
  onSend,
}: {
  card: UiCard;
  messageId: string;
  /** How it looks; the choice of the space around when left out. */
  look?: AiSettings["uiStyle"] | undefined;
  /** An example: its buttons call this instead of answering a message. */
  onSend?: (() => void) | undefined;
}) {
  const { t } = useTranslation("chat");
  const spaceLook = useAiSettings(useMentionSpace()).data?.settings.uiStyle;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentAction, setSentAction] = useState<string | null>(null);

  const built = useProcessor(card, messageId, async (payload) => {
    if (onSend) return onSend();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/messages/${messageId}/ui-action`, messageSchema, {
        body: { action: payload.name, context: payload.context },
      });
      setSentAction(payload.name);
    } catch (cause) {
      setError(
        cause instanceof ApiError ? cause.message : t("uiCard.sendFailed"),
      );
    } finally {
      setBusy(false);
    }
  });
  const processor = built === "failed" ? null : built?.processor;

  const sent = sentAction ?? card.answer?.action ?? null;

  const title = card.title === undefined ? undefined : plainLabel(card.title);
  if (processor === null) {
    return <CardPan wide plain title={title} text={t("uiCard.renderFailed")} />;
  }

  // web_core carries zod 3 while the app uses zod 4: the runtime surface is
  // the same, only the two packages' types cannot meet.
  const surface = processor?.model.getSurface(messageId) as unknown as
    | A2uiSurfaceModel
    | undefined;

  return (
    <CardPan wide plain busy={busy} title={title}>
      <div className="m-a2" data-look={look ?? spaceLook}>
        <MarkdownComponentContext.Provider value={UiMarkdown}>
          {surface === undefined ? null : <A2uiSurface surface={surface} />}
        </MarkdownComponentContext.Provider>
      </div>
      {error === null ? null : (
        <p role="alert" className="text-danger!">
          {error}
        </p>
      )}
      {sent === null ? null : (
        <p className="text-[13px]!">{t("uiCard.sent")}</p>
      )}
    </CardPan>
  );
}
