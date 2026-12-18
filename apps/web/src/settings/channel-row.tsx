import { type Channel, channelOf, channelSchema } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";

/** Which releases felis follows: the tagged ones, or the nightly builds too. */
export function ChannelRow({
  label,
  channel,
  current,
  onChange,
}: {
  label: string;
  channel: Channel;
  current: string;
  onChange: (channel: Channel) => void;
}) {
  const { t } = useTranslation("updates");
  // Data is never taken back to an older version: the next stable is awaited.
  const waits = channel === "stable" && channelOf(current) === "nightly";
  return (
    <div className="flex min-h-[54px] flex-wrap items-center gap-3.5 border-line border-t px-3.5 py-2.5 text-sm first:border-t-0">
      <span className="min-w-0 flex-[1_1_220px]">
        <span className="block font-medium">{label}</span>
        <span className="t3 text-[13px]">
          {waits ? t("page.channelWaits") : t(`page.channelHint.${channel}`)}
        </span>
      </span>
      <fieldset className="seg" aria-label={label}>
        {channelSchema.options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={channel === option}
            className={cn(channel === option && "on")}
            onClick={() => (channel === option ? undefined : onChange(option))}
          >
            {t(`page.channels.${option}`)}
          </button>
        ))}
      </fieldset>
    </div>
  );
}
