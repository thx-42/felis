import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { newThread, useEnterThread } from "../app-views/branch-api.ts";
import { ButtonMenu, type MenuEntry } from "../app-views/menu.tsx";
import { Glyph } from "../shell/glyphs.tsx";
import { Button } from "../ui/button.tsx";
import { useSummarize } from "./queries.ts";
import { openFinder } from "./side-view.ts";

/**
 * In a conversation's header: sum it up, or start the next one. A phone has no
 * room for the buttons beside the title: there, one menu holds them all.
 */
export function SessionActions({
  workspaceId,
  threadId,
  finder,
  writes,
}: {
  workspaceId: string;
  threadId: string;
  /** Whether it has sessions to look through. */
  finder: boolean;
  /** Opening a session or summing this one up: not where one only reads. */
  writes: boolean;
}) {
  const { t } = useTranslation("chat");
  const summarize = useSummarize(workspaceId, threadId);
  const enter = useEnterThread(workspaceId);
  const fresh = useMutation({
    mutationFn: async () => enter((await newThread(threadId)).id),
  });
  const failure = summarize.error ?? fresh.error;
  if (!finder && !writes) return null;
  const summarizeLabel = summarize.isPending
    ? t("sessions.summarizing")
    : t("sessions.summarize");
  const entries: MenuEntry[] = [
    ...(finder
      ? [{ label: t("sessions.title"), onSelect: () => openFinder() }]
      : []),
    ...(writes
      ? [
          {
            label: summarizeLabel,
            disabled: summarize.isPending,
            onSelect: () => summarize.mutate(),
          },
          {
            label: t("sessions.new"),
            disabled: fresh.isPending,
            onSelect: () => fresh.mutate(),
          },
        ]
      : []),
  ];
  return (
    <>
      {failure ? (
        <p role="alert" className="max-w-64 truncate text-xs text-danger">
          {failure.message}
        </p>
      ) : null}
      <span className="flex md:hidden">
        <ButtonMenu
          label={t("sessions.more")}
          className="icon-btn size-[var(--touch)]"
          entries={entries}
        >
          <span aria-hidden="true">···</span>
        </ButtonMenu>
      </span>
      {writes ? (
        <span className="flex items-center gap-2.5 max-md:hidden">
          <Button
            size="sm"
            variant="ghost"
            title={summarizeLabel}
            aria-label={summarizeLabel}
            disabled={summarize.isPending}
            onClick={() => summarize.mutate()}
          >
            <Glyph name="summary" className="size-5" />
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={fresh.isPending}
            onClick={() => fresh.mutate()}
          >
            + {t("sessions.new")}
          </Button>
        </span>
      ) : null}
    </>
  );
}

/** What a session came to, above its messages. */
export function SessionRecap({ summary }: { summary: string }) {
  const { t } = useTranslation("chat");
  return (
    <aside className="mx-auto mt-4 w-[calc(100%-3rem)] max-w-[760px] rounded-md border border-line bg-panel px-3.5 py-2.5">
      <p className="eyebrow">{t("sessions.recap")}</p>
      <p className="text-sm text-ink-2">{summary}</p>
    </aside>
  );
}
