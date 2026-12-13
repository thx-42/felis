import { A2uiSurface, MarkdownComponentContext } from "@a2ui/react";
import { type ActionPayload, MessageProcessor } from "@a2ui/web_core";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import {
  a2uiMessages,
  messageSchema,
  plainLabel,
  type UiCard,
} from "@felis/shared";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, api } from "../lib/api.ts";
import { Markdown } from "./markdown.tsx";
import "@material-symbols/font-400/outlined.css";
import { CardHeader } from "./card-header.tsx";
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
}: {
  card: UiCard;
  messageId: string;
}) {
  const { t } = useTranslation("chat");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentAction, setSentAction] = useState<string | null>(null);

  const built = useProcessor(card, messageId, async (payload) => {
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

  if (processor === null) {
    return (
      <section className="card mt-2 max-w-2xl p-4">
        {card.title === undefined ? null : (
          <div className="mb-2">
            <CardHeader icon="ask">{plainLabel(card.title)}</CardHeader>
          </div>
        )}
        <p className="t3 text-sm">{t("uiCard.renderFailed")}</p>
      </section>
    );
  }

  // web_core carries zod 3 while the app uses zod 4: the runtime surface is
  // the same, only the two packages' types cannot meet.
  const surface = processor?.model.getSurface(messageId) as unknown as
    | A2uiSurfaceModel
    | undefined;

  return (
    <section aria-busy={busy} className="card mt-2 max-w-2xl p-4">
      {card.title === undefined ? null : (
        <div className="mb-3">
          <CardHeader icon="ask">{plainLabel(card.title)}</CardHeader>
        </div>
      )}
      <MarkdownComponentContext.Provider value={UiMarkdown}>
        {surface === undefined ? null : <A2uiSurface surface={surface} />}
      </MarkdownComponentContext.Provider>
      {error === null ? null : (
        <p role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
      {sent === null ? null : (
        <p className="t3 mt-2 text-xs">{t("uiCard.sent")}</p>
      )}
    </section>
  );
}
