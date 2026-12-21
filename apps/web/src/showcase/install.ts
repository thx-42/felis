import "./clock.ts";
import { installFakeApi } from "./fake-api.ts";
import "./fixtures/index.ts";

// First import of the entry: the auth client keeps the fetch it finds when it is created.
installFakeApi();

// The site that frames this page follows its own day and night.
window.addEventListener("message", (event) => {
  const data: unknown = event.data;
  if (typeof data !== "object" || data === null || !("theme" in data)) return;
  if (data.theme === "light" || data.theme === "dark") {
    document.documentElement.dataset.theme = data.theme;
  }
});
