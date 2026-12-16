export type TourStepId =
  | "intro"
  | "dm"
  | "workspace"
  | "add-workspace"
  | "rooms"
  | "tools"
  | "team"
  | "workspace-settings"
  | "account"
  | "composer";

export type TourStep = {
  id: TourStepId;
  anchor: string | null;
  view: "dm" | "workspace";
};

const step = (
  id: TourStepId,
  anchor: string | null,
  view: TourStep["view"],
): TourStep => ({ id, anchor, view });

/** The tour's steps: fixed places, with the workspace's when there is one. */
export function tourSteps(hasWorkspace: boolean): TourStep[] {
  const intro = step("intro", null, "dm");
  const dm = step("dm", "dm", "dm");
  const composer = step("composer", "composer", "dm");
  if (!hasWorkspace) {
    return [
      intro,
      dm,
      step("add-workspace", "add-workspace", "dm"),
      step("account", "account", "dm"),
      composer,
    ];
  }
  return [
    intro,
    dm,
    step("workspace", "workspace", "dm"),
    step("rooms", "rooms", "workspace"),
    step("tools", "tools", "workspace"),
    step("team", "team", "workspace"),
    step("workspace-settings", "workspace-settings", "workspace"),
    composer,
  ];
}
