import { app, type BaseWindow } from "electron";

/**
 * The Dock icon lives only while the main window is open (D-252): closed, felis
 * stays in the menu bar alone. A minimized window keeps it, to be restored.
 */
export function followWindowInDock(window: BaseWindow): void {
  const dock = app.dock;
  if (dock === undefined) return;
  const sync = () => {
    const wanted = window.isVisible() || window.isMinimized();
    if (wanted === dock.isVisible()) return;
    if (!wanted) return dock.hide();
    // Coming back from a menu-bar helper, the window must take the focus
    // again or it cannot be moved.
    void dock.show().then(() => {
      if (window.isVisible()) window.focus();
    });
  };
  window.on("show", sync);
  window.on("hide", sync);
  window.on("minimize", sync);
  window.on("restore", sync);
  sync();
}
