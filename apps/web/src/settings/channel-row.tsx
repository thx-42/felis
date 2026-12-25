import { type Channel, channelOf, channelSchema } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Segmented } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";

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
    <Row
      className="m-chr"
      title={label}
      text={waits ? t("page.channelWaits") : t(`page.channelHint.${channel}`)}
      aside={
        <Segmented
          label={label}
          value={channel}
          options={channelSchema.options.map((id) => ({
            id,
            label: t(`page.channels.${id}`),
          }))}
          onChange={(id) => (channel === id ? undefined : onChange(id))}
        />
      }
    />
  );
}
