import { useDesktop } from "../kit/device.ts";
import { OwnHome } from "../shell/own-home.tsx";
import { useSpace } from "../space/queries.ts";
import { Today } from "./today.tsx";

/** One's own space: the day on a computer, one's agent and private talks on a phone. */
export function MessagesPage() {
  const own = useSpace()?.id;
  const desktop = useDesktop();
  if (own === undefined) return null;
  return desktop ? <Today workspaceId={own} /> : <OwnHome workspaceId={own} />;
}
