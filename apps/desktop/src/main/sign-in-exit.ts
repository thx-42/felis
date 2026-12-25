import { signInExitSchema } from "@felis/shared";
import { bridgeChannels } from "../bridge-api.ts";
import type { AppWindow } from "./app-window.ts";
import { handleBridge } from "./bridge-handler.ts";
import type { InstanceShell } from "./instance-shell.ts";
import type { LauncherController } from "./launcher-controller.ts";

/** The sign-in page's two ways out: the browser, or another felis. */
export function installSignInExit(
  view: AppWindow,
  shell: InstanceShell,
  launcher: LauncherController,
): void {
  const asking = () => {
    const origin = shell.signingIn;
    return origin === undefined ? undefined : { origin, token: "" };
  };
  handleBridge(
    view.instance.webContents,
    asking,
    bridgeChannels.leaveSignIn,
    async (raw) => {
      const to = signInExitSchema.parse(raw);
      const origin = shell.signingIn;
      if (origin === undefined) return null;
      shell.leaveSignIn();
      if (to === "browser") launcher.prepareBrowser(origin);
      else launcher.prepare("signin");
      view.showLauncher();
      return null;
    },
  );
}
