import type { WorkingAgent } from "@felis/shared";
import { type RefObject, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { currentLocale } from "../i18n/i18n.ts";
import { Button } from "../ui/button.tsx";
import { Highlights } from "./highlights.tsx";
import type { NextVersion, UpdatesView } from "./use-updates.ts";

/** "Nox, Milo et 2 autres", as the reader's language lists people. */
export function useWorkingNames(
  working: readonly WorkingAgent[],
  others: number,
): string {
  const { t } = useTranslation("updates");
  const names = working.map((agent) => agent.name);
  if (others > 0) names.push(t("others", { count: others }));
  return new Intl.ListFormat(currentLocale()).format(names);
}

function Working({ updates }: { updates: UpdatesView }) {
  const { t } = useTranslation("updates");
  const { working, othersWorking } = updates;
  const names = useWorkingNames(working, othersWorking);
  return (
    <div className="flex items-center gap-[8px] text-ink-2 text-sm">
      <span className="flex flex-none gap-[3px]">
        {working.slice(0, 4).map((agent) => (
          <CatAvatar
            key={agent.memberId}
            seed={agent.memberId}
            kind="agent"
            appearance={agent.appearance}
            size={26}
          />
        ))}
      </span>
      {t("working", { names, count: working.length + othersWorking })}
    </div>
  );
}

function Choices({
  updates,
  onClose,
}: {
  updates: UpdatesView;
  onClose: () => void;
}) {
  const { t } = useTranslation("updates");
  const atWork = updates.working.length + updates.othersWorking;
  const choose = (act: () => void) => () => {
    act();
    onClose();
  };
  const waiting = updates.phase === "waiting";
  if (atWork === 0 && !waiting) {
    return (
      <>
        <Button
          variant="accent"
          onClick={choose(() => updates.install("now"))}
          className="max-md:flex-1"
        >
          {t("now")}
        </Button>
        <Button variant="ghost" onClick={onClose} className="max-md:flex-1">
          {t("later")}
        </Button>
      </>
    );
  }
  return (
    <>
      {waiting ? (
        <Button
          variant="secondary"
          onClick={choose(updates.cancel)}
          className="max-md:flex-1"
        >
          {t("cancel")}
        </Button>
      ) : (
        <Button
          variant="accent"
          onClick={choose(() => updates.install("idle"))}
          className="max-md:flex-1"
        >
          {atWork === 1 ? t("whenDoneOne") : t("whenDone")}
        </Button>
      )}
      <Button
        variant="secondary"
        onClick={choose(() => updates.install("now"))}
        className="max-md:flex-1"
      >
        {t("rightNow")}
      </Button>
    </>
  );
}

/** Closes on Escape and on a click anywhere else. */
function useLeaving(card: RefObject<HTMLElement | null>, onClose: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const onPress = (event: PointerEvent) => {
      const { target } = event;
      if (!(target instanceof Element) || card.current?.contains(target))
        return;
      // The button that opened it closes it by itself.
      if (!target.closest("[data-update-button]")) onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPress);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPress);
    };
  }, [card, onClose]);
}

/** What the version brings, and when to install it: a sheet on a phone. */
export function UpdateCard({
  card,
  next,
  updates,
  onClose,
}: {
  card: RefObject<HTMLElement | null>;
  next: NextVersion;
  updates: UpdatesView;
  onClose: () => void;
}) {
  const { t } = useTranslation("updates");
  useLeaving(card, onClose);
  return (
    <section
      ref={card}
      aria-label={t("title", { version: next.version })}
      className="pop fixed bottom-[68px] left-[78px] z-30 w-[390px] overflow-hidden rounded-lg max-md:inset-x-2 max-md:bottom-[calc(0.5rem+env(safe-area-inset-bottom))] max-md:w-auto max-md:rounded-[26px]"
    >
      <span aria-hidden="true" className="fade fade-down o-25" />
      <div className="relative flex flex-col gap-[13px] p-[21px]">
        <h2 className="font-semibold text-[22px] tracking-tight">
          {t("title", { version: next.version })}
        </h2>
        <Highlights items={next.highlights} />
        {updates.working.length + updates.othersWorking > 0 ? (
          <Working updates={updates} />
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Choices updates={updates} onClose={onClose} />
        </div>
      </div>
    </section>
  );
}
