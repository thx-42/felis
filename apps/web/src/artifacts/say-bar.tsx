import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";

/** At the foot, as if to write: it brings back the conversation that is out of sight. */
export function SayBar({
  name,
  onTalk,
  unfold,
}: {
  name: string;
  onTalk: () => void;
  /** Set where the conversation was folded away beside it. */
  unfold: (() => void) | undefined;
}) {
  const { t } = useTranslation("artifacts");
  const desktop = useDesktop();
  if (desktop && unfold === undefined) return null;
  return (
    <button
      type="button"
      className="m-search m-mksay"
      onClick={() => {
        unfold?.();
        onTalk();
      }}
    >
      <Icon name="msg" />
      {t("making.say", { name })}
    </button>
  );
}
