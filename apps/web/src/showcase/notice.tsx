import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";

/** Fired when something the demo cannot do was asked for. */
export const blockedEvent = "felis-showcase-blocked";

export function announceBlocked(): void {
  window.dispatchEvent(new Event(blockedEvent));
}

/** Where the site's install page is, whatever the site's base path: this page lives in `<base>app/`. */
function installUrl(lang: string): string {
  const base = location.pathname.replace(/app\/[^/]*$/, "");
  return `${base}${lang}/install/`;
}

/** A centred card saying the action is not possible in the demo, with a way to the real thing. */
export function ShowcaseNotice() {
  const { t, i18n } = useTranslation("common");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(blockedEvent, show);
    const closeOnEscape = (event: KeyboardEvent) =>
      event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener(blockedEvent, show);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, []);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-[13px]">
      <button
        type="button"
        aria-label={t("showcase.close")}
        className="absolute inset-0 cursor-default bg-black/55 backdrop-blur-sm"
        onClick={() => setOpen(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="showcase-title"
        className="relative w-full max-w-sm rounded-2xl border border-line-2 bg-raised p-[21px] text-center shadow-2xl"
      >
        <h2 id="showcase-title" className="text-lg font-semibold">
          {t("showcase.title")}
        </h2>
        <p className="mt-2 text-sm text-ink-3">{t("showcase.body")}</p>
        <div className="mt-[21px] flex flex-col gap-2">
          <a
            className="btn btn-accent btn-lg"
            href={installUrl(i18n.language.slice(0, 2))}
            target="_top"
          >
            {t("showcase.install")}
          </a>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            {t("showcase.close")}
          </Button>
        </div>
      </div>
    </div>
  );
}
