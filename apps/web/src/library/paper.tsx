import { hueFor } from "../kit/hash-hue.ts";
import { skin } from "../kit/hue.ts";

/** A small sheet of paper; files of one kind share a colour. */
export function Paper({ type }: { type: string | null }) {
  return (
    <span
      className="m-pdf"
      aria-hidden="true"
      style={skin({ h: hueFor(type ?? "") })}
    >
      <i />
      <i />
      <i />
    </span>
  );
}
