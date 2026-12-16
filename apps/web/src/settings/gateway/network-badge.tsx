import type { GatewayNetwork } from "@felis/shared";
import type { CSSProperties } from "react";
import {
  type SimpleIcon,
  siDiscord,
  siImessage,
  siMatrix,
  siTelegram,
  siWhatsapp,
} from "simple-icons";

const brandIcons: Partial<Record<GatewayNetwork, SimpleIcon>> = {
  telegram: siTelegram,
  discord: siDiscord,
  whatsapp: siWhatsapp,
  imessage: siImessage,
  matrix: siMatrix,
};

const monograms: Record<GatewayNetwork, string> = {
  telegram: "T",
  discord: "D",
  whatsapp: "W",
  imessage: "i",
  matrix: "[m]",
  slack: "S",
};

/** A brand colour when simple-icons has a usable one, else a theme token. */
export function networkColor(network: GatewayNetwork): string {
  const icon = brandIcons[network];
  if (icon && icon.hex !== "000000") return `#${icon.hex}`;
  return network === "matrix" ? "var(--ink-2)" : "var(--accent)";
}

/** A messaging network's logo, or its monogram, on a tinted tile. */
export function NetworkBadge({
  network,
  size = 32,
}: {
  network: GatewayNetwork;
  size?: number;
}) {
  const icon = brandIcons[network];
  const color = networkColor(network);
  const monogram = monograms[network];
  const style: CSSProperties = {
    width: size,
    height: size,
    borderRadius: Math.round(size * 0.28),
    color,
    background: `color-mix(in oklab, ${color} 17%, var(--raised))`,
    fontSize: monogram.length > 1 ? size * 0.3 : size * 0.45,
  };
  return (
    <span
      aria-hidden="true"
      className="grid flex-none place-items-center font-bold tracking-[-0.03em]"
      style={style}
    >
      {icon ? (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width={Math.round(size * 0.54)}
          height={Math.round(size * 0.54)}
          fill="currentColor"
        >
          <path d={icon.path} />
        </svg>
      ) : (
        monogram
      )}
    </span>
  );
}
