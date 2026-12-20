import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { newThread, useEnterThread } from "../app-views/branch-api.ts";
import { ButtonMenu, type MenuEntry } from "../app-views/menu.tsx";
import { Button } from "../ui/button.tsx";
import { SessionButton } from "./session-button.tsx";
import { useSummaryAction } from "./summary-action.ts";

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
  const summarize = useSummaryAction(workspaceId, threadId);
  const enter = useEnterThread(workspaceId);
  const fresh = useMutation({
    mutationFn: async () => enter((await newThread(threadId)).id),
  });
  const failure = summarize.error ?? fresh.error;
  if (!writes && extra.length === 0) return null;
  const entries: MenuEntry[] = [
    ...extra,
    ...(writes
      ? [
          {
            label: summarize.label,
            hint: summarize.info,
            disabled: summarize.disabled,
            onSelect: summarize.run,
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
          <SessionButton
            icon="summary"
            hint={[t("commands.summary"), summarize.info]
              .filter(Boolean)
              .join(" · ")}
            aria-label={summarize.label}
            aria-disabled={summarize.disabled}
            className="aria-disabled:cursor-not-allowed aria-disabled:text-ink-3"
            onClick={summarize.run}
          />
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
