import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { newThread, useEnterThread } from "../app-views/branch-api.ts";
import { ButtonMenu, type MenuEntry } from "../app-views/menu.tsx";
import { Glyph } from "../shell/glyphs.tsx";
import { Button } from "../ui/button.tsx";
import { useSummarize } from "./queries.ts";

/**
 * In a conversation's header: sum it up, or start the next one. A phone has no
 * room for the buttons beside the title: there, one menu holds them all.
 */
export function SessionActions({
  workspaceId,
  threadId,
  writes,
  extra,
}: {
  workspaceId: string;
  threadId: string;
  /** Opening a session or summing this one up: not where one only reads. */
  writes: boolean;
  extra: MenuEntry[];
}) {
  const { t } = useTranslation("chat");
  const summarize = useSummarize(workspaceId, threadId);
  const enter = useEnterThread(workspaceId);
  const fresh = useMutation({
    mutationFn: async () => enter((await newThread(threadId)).id),
  });
  const failure = summarize.error ?? fresh.error;
  if (!writes && extra.length === 0) return null;
  const summarizeLabel = summarize.isPending
    ? t("sessions.summarizing")
    : t("sessions.summarize");
  const entries: MenuEntry[] = [
    ...extra,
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
          className="icon-btn size-[var(--touch)] flex-none"
          entries={entries}
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="size-5"
            fill="currentColor"
          >
            <circle cx="5" cy="12" r="1.4" />
            <circle cx="12" cy="12" r="1.4" />
            <circle cx="19" cy="12" r="1.4" />
          </svg>
        </ButtonMenu>
      </span>
      {writes ? (
        <span className="flex flex-none items-center gap-1 max-md:hidden">
          <button
            type="button"
            className="icon-btn size-8 flex-none gap-1 @3xl:h-11 @3xl:w-20 @3xl:flex-col @3xl:text-xs disabled:opacity-50"
            title={summarizeLabel}
            aria-label={summarizeLabel}
            disabled={summarize.isPending}
            onClick={() => summarize.mutate()}
          >
            <Glyph name="summary" className="size-5" />
            <span className="hidden max-w-full truncate @3xl:block">
              {summarizeLabel}
            </span>
          </button>
          <Button
            size="sm"
            variant="ghost"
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
