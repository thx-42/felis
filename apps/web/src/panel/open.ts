import { macPanel } from "./mac.ts";

/** A page of the instance, in the app's window (or here, in a browser). */
export function openPage(path: string): void {
  const mac = macPanel();
  if (mac) void mac.open(path);
  else window.location.assign(path);
}

export function openThread(at: { workspaceId: string; threadId: string }) {
  openPage(
    `/w/${encodeURIComponent(at.workspaceId)}/t/${encodeURIComponent(at.threadId)}`,
  );
}
