import { THEME_STORAGE_KEY } from "../theme/theme.ts";
import { installFakeApi } from "./fake-api.ts";
import "./fixtures/index.ts";

// First import of the entry: the auth client keeps the fetch it finds when it is created, and
// i18next reads the language when it starts.
const params = new URLSearchParams(location.search);
const lang = params.get("lang");
if (lang !== null) localStorage.setItem("felis.locale", lang);
const theme = params.get("theme");
if (theme === "light" || theme === "dark") {
  localStorage.setItem(THEME_STORAGE_KEY, theme);
}
installFakeApi();
