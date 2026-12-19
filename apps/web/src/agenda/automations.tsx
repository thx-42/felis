import type { AgendaItem } from "@felis/shared";
import * as Dialog from "@radix-ui/react-dialog";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { ItemChip } from "./item-chip.tsx";
import { countAutomations } from "./range.ts";

const flowPath =
  "M6 4.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 15.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 6.5h5a3 3 0 0 1 3 3v6";

/** What the day keeps aside until « Automatismes » is switched on. */
export type AutomationDetail = { day: Date; items: AgendaItem[] };

/** The day's automation count; a click opens their detail. */
export function AutomationsButton({
  count,
  onClick,
  className,
}: {
  count: number;
  onClick: () => void;
  className?: string;
}) {
  const { t } = useTranslation("rooms");
  if (count <= 0) return null;
  return (
    <button
      type="button"
      aria-label={t("agenda.automations.count", { count })}
      className={cn(
        "flex min-h-8 max-md:min-h-11 items-center gap-1.5 rounded-sm px-1 py-0.5 text-left text-xs text-ink-2 hover:bg-hover hover:text-ink",
        className,
      )}
      onClick={onClick}
    >
      <LineIcon d={flowPath} className="size-3 flex-none" />
      <span className="max-lg:hidden">
        {t("agenda.automations.count", { count })}
      </span>
      <span className="lg:hidden">{count}</span>
    </button>
  );
}

/** Every automation of one day, with its time, kind and outcome. */
export function AutomationsDialog({
  detail,
  onClose,
  onOpen,
}: {
  detail: AutomationDetail | undefined;
  onClose: () => void;
  onOpen: (eventId: string) => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  const count = countAutomations(detail?.items ?? []);
  const date =
    detail === undefined
      ? ""
      : detail.day.toLocaleDateString(i18n.language, {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        });
  return (
    <Dialog.Root
      open={detail !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content
          aria-describedby={undefined}
          className="pop fixed top-1/2 left-1/2 z-40 flex max-h-[min(80dvh,560px)] w-[min(92vw,460px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 p-5 text-ink"
        >
          {detail === undefined ? null : (
            <>
              <header className="flex items-start justify-between gap-3">
                <div>
                  <Dialog.Title className="h2">
                    {t("agenda.automations.detailTitle", { date })}
                  </Dialog.Title>
                  <p className="t3 mt-1 text-xs">
                    <span className="max-lg:hidden">
                      {t("agenda.automations.count", { count })}
                    </span>
                    <span className="lg:hidden">{count}</span>
                  </p>
                </div>
                <Dialog.Close asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t("agenda.automations.close")}
                    title={t("agenda.automations.close")}
                  >
                    <CloseIcon />
                  </Button>
                </Dialog.Close>
              </header>
              <ul className="flex min-h-0 flex-col gap-1 overflow-y-auto">
                {detail.items.map((item) => (
                  <li key={`${item.kind}-${item.ref}-${item.start}`}>
                    <ItemChip item={item} onOpen={onOpen} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
