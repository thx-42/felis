import type { SessionOrigin as SessionOriginInfo } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { NetworkBadge } from "../settings/gateway/network-badge.tsx";

/** Where a conversation came from: the messaging app's logo and whose it is. */
export function SessionOrigin({
  origin,
  bare = false,
}: {
  origin: SessionOriginInfo;
  /** The logo alone. */
  bare?: boolean;
}) {
  const { t } = useTranslation(["chat", "gateway"]);
  const label = t("sessions.origin", {
    network: t(`gateway:networks.${origin.network}.name`),
    name: origin.connectionName,
  });
  return (
    <span role="img" aria-label={label} title={label} className="m-orn">
      <NetworkBadge network={origin.network} size={18} />
      {bare ? null : <span aria-hidden="true">{origin.connectionName}</span>}
    </span>
  );
}
