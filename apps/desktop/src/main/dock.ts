import { app, type BaseWindow } from "electron";

/**
 * The Dock icon lives only while the main window is open (D-252): closed, felis
 * stays in the menu bar alone. A minimized window keeps it, to be restored.
 */
export function followWindowInDock(window: BaseWindow): void {
  const dock = app.dock;
  if (dock === undefined) return;
  const sync = () => {
    if (window.isVisible() || window.isMinimized()) void dock.show();
    else dock.hide();
  };
  window.on("show", sync);
  window.on("hide", sync);
  window.on("minimize", sync);
  window.on("restore", sync);
  sync();
}
