import { Button } from "../ui/button.tsx";
import { IconButton } from "./bits.tsx";
import { useDesktop } from "./device.ts";

/** What adds to a list, beside its search: its name, or a « + » on a phone. */
export function AddButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return useDesktop() ? (
    <Button variant="secondary" onClick={onClick}>
      {label}
    </Button>
  ) : (
    <IconButton name="plus" label={label} onClick={onClick} />
  );
}
