import { Link as RouterLink } from "@tanstack/react-router";
import { Icon } from "../kit/icon.tsx";

/** The file something was read in, one press away. */
export function FileLink({
  workspaceId,
  path,
  title,
}: {
  workspaceId: string;
  path: string;
  title: string;
}) {
  return (
    <RouterLink
      className="m-qfile"
      params={{ workspaceId }}
      to="/w/$workspaceId/library"
      search={{ tab: "files", file: path }}
    >
      <Icon name="file" />
      <span className="truncate">{title}</span>
    </RouterLink>
  );
}
