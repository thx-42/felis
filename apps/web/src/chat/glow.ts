import type { Place } from "@felis/shared";

/** How long the opened page has to show the button, and how long it shines. */
const waitMs = 5000;
const shineMs = 2400;

/** The `data-glow` name of a place's useful button: its section. */
function glowName(place: Place): string {
  return place.slice(place.indexOf(".") + 1);
}

function shine(element: Element): void {
  element.scrollIntoView({ block: "center", behavior: "smooth" });
  element.classList.add("glow");
  window.setTimeout(() => element.classList.remove("glow"), shineMs);
}

/**
 * Makes the useful button of a place shine once the page shows it (D-259).
 * Pages without such a button simply open: nothing shines.
 */
export function glowWhenShown(place: Place, root: ParentNode = document): void {
  const selector = `[data-glow="${glowName(place)}"]`;
  const found = root.querySelector(selector);
  if (found !== null) {
    shine(found);
    return;
  }
  const observer = new MutationObserver(() => {
    const element = root.querySelector(selector);
    if (element === null) return;
    observer.disconnect();
    shine(element);
  });
  observer.observe(root === document ? document.body : root, {
    childList: true,
    subtree: true,
  });
  window.setTimeout(() => observer.disconnect(), waitMs);
}
